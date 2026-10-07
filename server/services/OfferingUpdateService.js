/**
 * services/OfferingUpdateService.js
 *
 * Rules for updating a course offering and its slots (req 25). It builds an update plan and throws
 * on any violation; CourseOfferingsController.updateOffering runs the plan. Slot checks and clash
 * checks come from OfferingSlotsService.js so create (req 22) and update use the same rules and wording.
 *
 * Body of PATCH /api/courseOfferings/:id (every key optional, at least one required):
 *   {
 *     "instructors": ["Dr. A"],                              // replaces the list (a comma-separated string works too)
 *     "eligibleGroups": [{ "major": "CS", "semester": 5 }],  // replaces the list
 *     "slots": [
 *       { "_id": "<existing slot id>", "day": "Monday", "maxCapacity": 100 },  // edit: only the fields to change
 *       { "type": "Tutorial", "groupNumber": 4, "lectureGroup": 1, "day": "Sunday", "startTime": "08:15",
 *         "endTime": "09:45", "room": "C7.101", "maxCapacity": 25 }             // add: no _id, every field needed
 *     ]
 *   }
 * lectureGroup (tutorials and labs): the group whose lectures its students attend.
 * eligibleGroups on a lecture slot: which of the offering's eligible groups attend that lecture group.
 * The result must follow the req 22 group rules (OfferingSlotsService.findGroupProblems): a tutorial
 * or lab can't overlap its group's lectures, tutorial N and lab N can't overlap, every eligible group
 * needs a lecture group. Removing an eligible group that a standard schedule template still uses is a 409.
 *
 * Templates and student schedules (req 28-30) point at slots by id:
 *  - a slot they use can't get another number or group (409): its students would silently attend another group;
 *  - a new session of a group a template uses (e.g. a second weekly lecture for group 2) is added to that
 *    template, because a template takes every session of its groups (409 if it would clash there). Students
 *    already assigned get it when they are assigned to the group again (req 30); the response's warnings say so.
 * course and academicTerm can't change on an existing offering, publicationStatus has its own
 * endpoint (/:id/publish), and assignedCount / remainingCapacity are never read from the request.
 * An existing slot keeps its _id (templates and student schedules point at it) and its type.
 * Several slots may share a type and group number: one group can meet more than once a week.
 *
 * 400 -> every problem in the body in one message (same style as req 22).
 * 404 -> a slot _id that is not in this offering.
 * 409 -> a conflict with existing data, in one message: capacity below assignedCount, a room used
 *        by another offering, or a clash inside a student schedule or standard schedule template.
 */

const mongoose = require("mongoose");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const { readSlot, findGroupProblems, findClashesWithin, findRoomClashesInTerm, slotLabel, slotName } = require("./OfferingSlotsService");
// Required so Mongoose has the User model registered for populate().
require("../models/User");

const MAJORS = ["CS", "DMET"];
const MAX_SEMESTER = 10;
const MAX_INSTRUCTOR_LENGTH = 80;
const EDITABLE_SLOT_FIELDS = ["groupNumber", "lectureGroup", "eligibleGroups", "day", "startTime", "endTime", "room", "maxCapacity"];
// lectureGroup belongs to tutorials and labs, eligibleGroups to lectures (see OfferingSlotsService).
const TYPE_ONLY_FIELDS = { lectureGroup: ["Tutorial", "Lab"], eligibleGroups: ["Lecture"] };
const groupsKey = (groups) => (groups || []).map((g) => `${g.major}-${g.semester}`).sort().join("|");
const sameValue = (key, a, b) => (key === "eligibleGroups" ? groupsKey(a) === groupsKey(b) : a === b);
// findGroupProblems may fill in a lecture's eligibleGroups, so it always gets copies.
const copySlots = (slots) => slots.map((slot) => ({ ...slot, eligibleGroups: slot.eligibleGroups?.map((g) => ({ ...g })) }));
const SYSTEM_SLOT_FIELDS = ["assignedCount", "remainingCapacity"];
const EDITABLE_TOP_LEVEL = ["instructors", "eligibleGroups", "slots"];
const LOCKED_TOP_LEVEL = {
  course: "course can't be changed on an existing offering.",
  academicTerm: "academicTerm can't be changed on an existing offering.",
  publicationStatus: "publicationStatus can't be changed here; use PATCH /api/courseOfferings/:id/publish.",
};

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// "HH:MM" strings compare correctly as text (same rule as OfferingSlotsService)
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// ---------- offering-level fields (same wording as req 22) ----------

function readInstructors(value, problems) {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const names = [
    ...new Set(raw.filter((n) => typeof n === "string").map((n) => n.trim().replace(/\s+/g, " ")).filter(Boolean)),
  ];
  if (names.length === 0) {
    problems.push("instructors must list at least one assigned instructor.");
    return null;
  }
  if (names.some((n) => n.length > MAX_INSTRUCTOR_LENGTH)) {
    problems.push(`Each instructor name must be at most ${MAX_INSTRUCTOR_LENGTH} characters.`);
    return null;
  }
  return names;
}

function readEligibleGroups(value, course, code, problems) {
  const raw = Array.isArray(value) ? value : [];
  if (raw.length === 0) {
    problems.push('eligibleGroups must list at least one major and semester, e.g. { "major": "CS", "semester": 5 }.');
    return null;
  }
  const before = problems.length;
  const groups = [];
  raw.forEach((group, index) => {
    const at = `Eligible group ${index + 1}`;
    const major = typeof group?.major === "string" ? group.major.trim().toUpperCase() : "";
    const semester = Number(group?.semester);
    if (!MAJORS.includes(major)) return problems.push(`${at}: major must be ${MAJORS.join(" or ")}.`);
    if (!(Number.isInteger(semester) && semester >= 1 && semester <= MAX_SEMESTER)) {
      return problems.push(`${at}: semester must be a whole number from 1 to ${MAX_SEMESTER}.`);
    }
    if (groups.some((g) => g.major === major && g.semester === semester)) {
      return problems.push(`${major} semester ${semester} is listed twice in eligibleGroups.`);
    }
    if (course && (course.facultyMajor || []).length > 0 && !course.facultyMajor.includes(major)) {
      return problems.push(
        `${code} is not a ${major} course in the catalogue (its majors: ${course.facultyMajor.join(", ")}). Add ${major} to the course first (req 20).`
      );
    }
    groups.push({ major, semester });
  });
  return problems.length > before ? null : groups;
}

// ---------- slots ----------

// Reads the "slots" array. Returns { patches, additions }; problems are pushed onto `problems`.
function readSlotItems(offering, rawSlots, problems) {
  const patches = [];
  const additions = [];
  if (!Array.isArray(rawSlots) || rawSlots.length === 0) {
    problems.push("slots must list at least one slot to edit or add.");
    return { patches, additions };
  }

  const existingById = new Map((offering.slots || []).map((s) => [String(s._id), s]));
  const seen = new Set();

  rawSlots.forEach((raw, index) => {
    const at = `Slot ${index + 1}`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      problems.push(`${at}: must be an object.`);
      return;
    }

    const isEdit = "_id" in raw;
    const allowed = isEdit ? EDITABLE_SLOT_FIELDS : ["type", ...EDITABLE_SLOT_FIELDS];
    const before = problems.length;
    for (const key of Object.keys(raw)) {
      if (key === "_id" || allowed.includes(key)) continue;
      if (SYSTEM_SLOT_FIELDS.includes(key)) problems.push(`${at}: ${key} is calculated by the system and can't be set.`);
      else if (key === "type") problems.push(`${at}: type can't be changed on an existing slot; add a new slot with the type you need.`);
      else problems.push(`${at}: unknown field "${key}".`);
    }
    if (problems.length > before) return;

    if (!isEdit) {
      const cleaned = readSlot(raw, at, problems);
      if (cleaned) additions.push(cleaned);
      return;
    }

    if (!mongoose.isValidObjectId(raw._id)) {
      problems.push(`${at}: _id must be the id of an existing slot (leave _id out to add a new slot).`);
      return;
    }
    const slotId = String(raw._id).toLowerCase();
    const existing = existingById.get(slotId);
    if (!existing) fail(404, `${at}: slot ${slotId} does not belong to this offering.`);
    if (seen.has(slotId)) {
      problems.push(`${at}: slot ${slotId} appears twice in slots.`);
      return;
    }
    seen.add(slotId);

    const sent = EDITABLE_SLOT_FIELDS.filter((key) => key in raw);
    if (sent.length === 0) {
      problems.push(`${at}: send at least one field to change.`);
      return;
    }
    const wrongType = sent.filter((key) => TYPE_ONLY_FIELDS[key] && !TYPE_ONLY_FIELDS[key].includes(existing.type));
    if (wrongType.length > 0) {
      wrongType.forEach((key) => problems.push(`${at}: ${key} is only for ${TYPE_ONLY_FIELDS[key].join(" and ").toLowerCase()} slots, not a ${existing.type.toLowerCase()}.`));
      return;
    }

    // Validate the slot as it would look after the edit, with the same checks as create.
    const candidate = {
      type: existing.type,
      groupNumber: existing.groupNumber,
      day: existing.day,
      startTime: existing.startTime,
      endTime: existing.endTime,
      room: existing.room,
      maxCapacity: existing.maxCapacity,
      lectureGroup: existing.lectureGroup,
      eligibleGroups: existing.eligibleGroups,
    };
    for (const key of sent) candidate[key] = raw[key];
    const cleaned = readSlot(candidate, at, problems);
    if (!cleaned) return;

    const changes = {};
    for (const key of sent) if (!sameValue(key, cleaned[key], existing[key])) changes[key] = cleaned[key];
    if (Object.keys(changes).length > 0) patches.push({ existing, changes });
  });

  return { patches, additions };
}

// Templates are assumed to reference slots like the schedule models do (courses[].slots[].slotId).
// Fail loudly rather than silently skip the check if that ever stops being true.
function templateHasSlotRefs() {
  const courses = StandardScheduleTemplate.schema.path("courses");
  return Boolean(courses?.schema?.path("slots")?.schema?.path("slotId"));
}

// How many documents of `Model` (student schedules or templates) that use the slot would contain
// a timetable clash once `moved` takes its new day and time.
async function countClashes(Model, moved, updatedById) {
  const documents = await Model.find({ "courses.slots.slotId": moved._id })
    .populate({ path: "courses.offering", select: "slots" })
    .lean();

  let clashes = 0;
  for (const doc of documents) {
    let clash = false;
    for (const entry of doc.courses || []) {
      for (const ref of entry.slots || []) {
        if (String(ref.slotId) === String(moved._id)) continue;
        const other =
          updatedById.get(String(ref.slotId)) ||
          (entry.offering?.slots || []).find((s) => String(s._id) === String(ref.slotId));
        if (other && overlaps(other, moved)) clash = true;
      }
    }
    if (clash) clashes += 1;
  }
  return clashes;
}

/**
 * Validates the request and returns { filter, update }, or null when nothing would change.
 * `offering` is the lean offering, `course` its catalogue course (may be null).
 */
async function planOfferingUpdate(offering, course, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "The request body must be a JSON object.");

  const problems = [];
  const code = course ? course.courseCode : "The offering";

  for (const key of Object.keys(body)) {
    if (LOCKED_TOP_LEVEL[key]) problems.push(LOCKED_TOP_LEVEL[key]);
    else if (!EDITABLE_TOP_LEVEL.includes(key)) problems.push(`Unknown field "${key}".`);
  }
  if (Object.keys(body).length === 0) problems.push("Nothing to update: send instructors, eligibleGroups and/or slots.");

  const set = {};

  if (body.instructors !== undefined) {
    const instructors = readInstructors(body.instructors, problems);
    if (instructors && JSON.stringify(instructors) !== JSON.stringify(offering.instructors || [])) set.instructors = instructors;
  }
  if (body.eligibleGroups !== undefined) {
    const groups = readEligibleGroups(body.eligibleGroups, course, code, problems);
    if (groups) {
      const key = (g) => `${g.major}|${g.semester}`;
      const current = (offering.eligibleGroups || []).map(key).sort().join(",");
      if (groups.map(key).sort().join(",") !== current) set.eligibleGroups = groups;
    }
  }

  let patches = [];
  let additions = [];
  let slotsReadable = true;
  if (body.slots !== undefined) {
    const before = problems.length;
    ({ patches, additions } = readSlotItems(offering, body.slots, problems));
    slotsReadable = problems.length === before;
  }

  // The offering as it would look after the update, checked with the req 22 rules: clashes inside the
  // offering and the group links. Only problems this update introduces are reported, so old data (e.g. an
  // offering created before the links existed) never blocks an unrelated edit.
  if (slotsReadable && (body.slots !== undefined || set.eligibleGroups)) {
    const updatedById = new Map(patches.map((p) => [String(p.existing._id), { ...p.existing, ...p.changes }]));
    const finalSlots = [...(offering.slots || []).map((s) => updatedById.get(String(s._id)) || s), ...additions];
    const finalGroups = set.eligibleGroups || offering.eligibleGroups || [];
    const old = new Set([
      ...findClashesWithin(offering.slots || [], code),
      ...findGroupProblems(copySlots(offering.slots || []), code, offering.eligibleGroups || []),
    ]);
    problems.push(
      ...[...findClashesWithin(finalSlots, code), ...findGroupProblems(copySlots(finalSlots), code, finalGroups)].filter((m) => !old.has(m))
    );
  }

  if (problems.length > 0) fail(400, problems.join(" "));

  // ----- conflicts with existing data (409) -----
  const conflicts = [];
  const warnings = [];
  const merged = patches.map((p) => ({ ...p.existing, ...p.changes }));
  const updatedById = new Map(merged.map((m) => [String(m._id), m]));
  const newSlots = additions.map((slot) => ({ _id: new mongoose.Types.ObjectId(), ...slot, assignedCount: 0, remainingCapacity: slot.maxCapacity }));

  // A slot that templates or student schedules use keeps its number and group: changing them would move
  // those students to another group without anyone noticing. Add a new session instead.
  for (const p of patches.filter((x) => "groupNumber" in x.changes || "lectureGroup" in x.changes)) {
    const used = await countUses({ "courses.slots.slotId": p.existing._id });
    if (used.schedules + used.templates > 0) {
      const where = [used.schedules > 0 && `${used.schedules} student schedule(s)`, used.templates > 0 && `${used.templates} standard schedule template(s)`]
        .filter(Boolean)
        .join(" and ");
      conflicts.push(
        `${code}: ${slotLabel(p.existing)} is used by ${where}, so its ${"groupNumber" in p.changes ? "number" : "group"} can't change (those students would silently attend another group). Add a new session instead, or move them first.`
      );
    }
  }

  // New sessions of a group that a template uses join that template (and must not clash in it).
  const templateAdds = newSlots.length > 0 ? await planTemplateAdds(offering, merged, newSlots, code, conflicts, warnings) : [];

  for (const p of patches) {
    if (p.changes.maxCapacity !== undefined && p.changes.maxCapacity < p.existing.assignedCount) {
      conflicts.push(
        `${code}: ${slotLabel(p.existing)} already has ${p.existing.assignedCount} assigned student(s), so maxCapacity can't be lowered to ${p.changes.maxCapacity}.`
      );
    }
  }

  if (set.eligibleGroups) {
    const removed = (offering.eligibleGroups || []).filter((g) => !set.eligibleGroups.some((n) => n.major === g.major && n.semester === g.semester));
    for (const g of removed) {
      const used = await StandardScheduleTemplate.countDocuments({ "courses.offering": offering._id, major: g.major, semester: g.semester });
      if (used > 0) {
        conflicts.push(`${code}: ${used} ${g.major} semester ${g.semester} schedule template(s) use this offering, so that eligible group can't be removed. Take the course out of those templates first (req 29).`);
      }
    }
  }

  // Rooms used by other offerings of the term: every new slot and every slot whose day, time or room changed
  const roomChecks = [
    ...patches.filter((p) => ["day", "startTime", "endTime", "room"].some((k) => k in p.changes)).map((p) => ({ ...p.existing, ...p.changes })),
    ...additions,
  ];
  if (roomChecks.length > 0) conflicts.push(...(await findRoomClashesInTerm(offering.academicTerm, roomChecks, offering._id)));

  // Timetable clashes: a slot that moves must not overlap another session in any student schedule
  // or standard schedule template that already uses it.
  const moved = patches.filter((p) => ["day", "startTime", "endTime"].some((k) => k in p.changes));
  if (moved.length > 0 && !templateHasSlotRefs()) {
    fail(500, "StandardScheduleTemplate has no courses.slots.slotId path, so template clashes can't be checked. Adjust OfferingUpdateService.countClashes to the template model.");
  }
  for (const p of moved) {
    const slot = updatedById.get(String(p.existing._id));
    const [normal, advising, templates] = await Promise.all([
      countClashes(NormalStudentSchedule, slot, updatedById),
      countClashes(AdvisingStudentSchedule, slot, updatedById),
      countClashes(StandardScheduleTemplate, slot, updatedById),
    ]);
    const where = [
      normal + advising > 0 && `${normal + advising} student schedule(s)`,
      templates > 0 && `${templates} standard schedule template(s)`,
    ].filter(Boolean);
    if (where.length > 0) {
      conflicts.push(`${code}: moving ${slotLabel(p.existing)} to ${slotLabel(slot)} would clash with other sessions in ${where.join(" and ")} that use it.`);
    }
  }

  if (conflicts.length > 0) fail(409, conflicts.join(" "));

  // ----- build the update -----
  if (patches.length > 0 || additions.length > 0) {
    const finalSlots = [
      ...(offering.slots || []).map((s) => {
        const m = updatedById.get(String(s._id));
        if (!m) return s;
        const p = patches.find((x) => String(x.existing._id) === String(s._id));
        if (p.changes.maxCapacity !== undefined) m.remainingCapacity = p.changes.maxCapacity - p.existing.assignedCount;
        return m;
      }),
      ...newSlots,
    ];
    set.slots = finalSlots;
  }

  if (Object.keys(set).length === 0) return null;

  // The slots array is rewritten in one update, so it only applies if no slot was added, removed or
  // given/released a seat since it was read; otherwise it matches nothing and the controller answers 409.
  const filter = { _id: offering._id };
  if (set.slots) {
    const current = offering.slots || [];
    filter.slots = { $size: current.length };
    if (current.length > 0) {
      filter.$and = current.map((s) => ({ slots: { $elemMatch: { _id: s._id, assignedCount: s.assignedCount } } }));
    }
  }

  return { filter, update: { $set: set }, templateAdds, warnings };
}

// How many student schedules and standard schedule templates match `filter`.
async function countUses(filter) {
  const [normal, advising, templates] = await Promise.all([
    NormalStudentSchedule.countDocuments(filter),
    AdvisingStudentSchedule.countDocuments(filter),
    StandardScheduleTemplate.countDocuments(filter),
  ]);
  return { schedules: normal + advising, templates };
}

// For each new session: the templates whose group it belongs to (same type and number as a session the template
// already takes from this offering). Pushes a 409 when it would clash with the template's other sessions, and a
// warning when students are already assigned to that group. Returns [{ templateId, offeringId, slotId, type }].
async function planTemplateAdds(offering, merged, newSlots, code, conflicts, warnings) {
  const templates = await StandardScheduleTemplate.find({ "courses.offering": offering._id })
    .populate("courses.offering", "slots")
    .lean();
  if (templates.length === 0) return [];

  // This offering's slots as they will be after the update.
  const mergedById = new Map(merged.map((m) => [String(m._id), m]));
  const ownSlots = [...(offering.slots || []).map((x) => mergedById.get(String(x._id)) || x), ...newSlots];
  const ownById = new Map(ownSlots.map((x) => [String(x._id), x]));

  const adds = [];
  for (const template of templates) {
    const entry = template.courses.find((c) => String(c.offering?._id || c.offering) === String(offering._id));
    if (!entry) continue;
    const takes = new Set(entry.slots.map((ref) => ownById.get(String(ref.slotId))).filter(Boolean).map((x) => `${x.type}-${x.groupNumber}`));
    const joining = newSlots.filter((x) => takes.has(`${x.type}-${x.groupNumber}`));
    if (joining.length === 0) continue;

    // Every session the template's group attends, from all its courses (with this offering's updated times).
    const sessions = template.courses.flatMap((c) =>
      c.slots
        .map((ref) => (String(c.offering?._id || c.offering) === String(offering._id) ? ownById.get(String(ref.slotId)) : (c.offering?.slots || []).find((x) => String(x._id) === String(ref.slotId))))
        .filter(Boolean)
    );
    const group = `${template.major} semester ${template.semester} group ${template.groupNumber}`;
    let clash = false;
    for (const slot of joining) {
      const hit = sessions.find((x) => x.day === slot.day && x.startTime < slot.endTime && slot.startTime < x.endTime);
      if (hit) {
        clash = true;
        conflicts.push(`${code}: the new ${slotLabel(slot)} joins ${group}'s template, but it clashes there with a session on ${hit.day} ${hit.startTime}–${hit.endTime}. Pick another time.`);
      }
    }
    if (clash) continue;
    joining.forEach((slot) => adds.push({ templateId: template._id, offeringId: offering._id, slotId: slot._id, type: slot.type }));

    // Students already in that group keep their copy until they are assigned again (req 30).
    const schedules = await NormalStudentSchedule.find({ academicTerm: template.academicTerm, groupNumber: template.groupNumber })
      .select("student")
      .populate("student", "major currentSemester")
      .lean();
    const students = schedules.filter((x) => x.student && x.student.major === template.major && x.student.currentSemester === template.semester).length;
    const names = joining.map(slotName).join(" and ");
    warnings.push(
      students > 0
        ? `The new ${names} was added to ${group}'s template. Its ${students} assigned student(s) don't have it yet: assign them to the group again (req 30) to add it to their schedules.`
        : `The new ${names} was added to ${group}'s template.`
    );
  }
  return adds;
}

module.exports = { planOfferingUpdate };