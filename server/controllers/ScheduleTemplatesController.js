/**
 * controllers/ScheduleTemplatesController.js
 *
 * Request handlers for the `scheduleTemplates` resource: Standard schedule
 * templates for Normal Students (req 28-30). Each handler is wired to its
 * method, path and role guard in routes/ScheduleTemplatesRoutes.js, mounted
 * at /api/scheduleTemplates.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const AcademicTerm = require("../models/AcademicTerm");
const CourseOffering = require("../models/CourseOffering");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const { getCurrentTerm } = require("../services/WorkflowStatusService");
const CapacityService = require("../services/CapacityService");
const User = require("../models/User");
// Required so Mongoose has the Course model registered for populate().
require("../models/Course");

const MAJORS = ["CS", "DMET"];
const MIN_SEMESTER = 1;
const MAX_SEMESTER = 10;
const MAX_GROUP_NUMBER = 99;
const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"];
// The body field that names the chosen group of each slot type.
const GROUP_FIELDS = { Lecture: "lectureGroup", Tutorial: "tutorialGroup", Lab: "labGroup" };
const DAY_ORDER = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const isWholeNumber = (value) => Number.isInteger(value) || (typeof value === "string" && /^\d+$/.test(value.trim()));
const toWholeNumber = (value) => (isWholeNumber(value) ? Number(value) : NaN);
const isGiven = (value) => value !== undefined && value !== null && value !== "";
// "CSEN 701 group 2 lecture", "CSEN 701 tutorial 23": lectures are named by their group, tutorials and labs by their number.
const slotName = (code, slot) => `${code} ${slot.type === "Lecture" ? `group ${slot.groupNumber} lecture` : `${slot.type.toLowerCase()} ${slot.groupNumber}`}`;
// "HH:MM" strings compare correctly as text, so two slots overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// Reads and checks a template body (req 28, and req 29 for the merged result of an update). Every problem is
// collected and reported in one 400, so the Coordinator can fix them all at once. Returns what the
// template is built from: the term and, per course, its offering, the chosen group numbers and all
// the sessions (slots) of those groups.
async function readTemplateInput(body) {
  const problems = [];
  const warnings = []; // allowed, but worth a look (e.g. tutorial 23 paired with a group it doesn't belong to)

  let academicTerm = null;
  if (!mongoose.isValidObjectId(body.academicTerm)) {
    problems.push("academicTerm must be a valid academic term id.");
  } else {
    academicTerm = await AcademicTerm.findById(body.academicTerm).select("year season").lean();
    if (!academicTerm) problems.push("That academic term does not exist.");
  }

  const major = typeof body.major === "string" ? body.major.trim().toUpperCase() : "";
  if (!MAJORS.includes(major)) problems.push(`major must be one of: ${MAJORS.join(", ")}.`);

  const semester = toWholeNumber(body.semester);
  if (!(semester >= MIN_SEMESTER && semester <= MAX_SEMESTER)) {
    problems.push(`semester must be a whole number from ${MIN_SEMESTER} to ${MAX_SEMESTER}.`);
  }

  const groupNumber = toWholeNumber(body.groupNumber);
  if (!(groupNumber >= 1 && groupNumber <= MAX_GROUP_NUMBER)) {
    problems.push(`groupNumber must be a whole number from 1 to ${MAX_GROUP_NUMBER}.`);
  }

  const entries = Array.isArray(body.courses) ? body.courses : [];
  if (entries.length === 0) problems.push("courses must list at least one course offering with its slots.");

  // The offerings the template uses, loaded in one query.
  const offeringIds = entries.map((e) => e && e.offering).filter((id) => mongoose.isValidObjectId(id));
  const offerings = await CourseOffering.find({ _id: { $in: offeringIds } })
    .populate("course", "courseCode courseName creditHours")
    .lean();
  const offeringById = new Map(offerings.map((o) => [String(o._id), o]));

  const courses = [];
  const seenCourses = new Set();
  entries.forEach((entry, index) => {
    const at = `Course ${index + 1}`;
    if (!entry || !mongoose.isValidObjectId(entry.offering)) {
      problems.push(`${at}: offering must be a valid course offering id.`);
      return;
    }
    const offering = offeringById.get(String(entry.offering));
    if (!offering || !offering.course) {
      problems.push(`${at}: that course offering does not exist.`);
      return;
    }
    const code = offering.course.courseCode;

    if (academicTerm && String(offering.academicTerm) !== String(academicTerm._id)) {
      problems.push(`${code}: this offering belongs to another academic term.`);
    }
    // req 27: only published offerings may be used when creating schedules.
    if (offering.publicationStatus !== "Published") {
      problems.push(`${code}: the offering is not published. Publish it first (req 27).`);
    }
    // The offering must be open to this major and semester (its eligible groups, req 22).
    const groups = offering.eligibleGroups || [];
    if (MAJORS.includes(major) && semester && groups.length > 0 && !groups.some((g) => g.major === major && g.semester === semester)) {
      const allowed = groups.map((g) => `${g.major} semester ${g.semester}`).join(", ");
      problems.push(`${code}: the offering is not open to ${major} semester ${semester} (it is open to ${allowed}).`);
    }
    const courseKey = String(offering.course._id);
    if (seenCourses.has(courseKey)) {
      problems.push(`${code} is listed twice. Keep one.`);
      return;
    }
    seenCourses.add(courseKey);

    // The chosen groups: per type, the number the study group attends, and every weekly session of it
    // (two lectures a week, a double lab). Tutorials and labs default to the template's own number
    // (study group 23 attends tutorial 23 and lab 23). The group (lecture group) defaults to the only one
    // there is, or else to the group the chosen tutorial / lab belongs to (tutorial 23 -> group 2).
    const chosen = [];
    const picked = {};
    const pickNumber = (type, fallback, hint = "") => {
      const field = GROUP_FIELDS[type];
      const ofType = (offering.slots || []).filter((s) => s.type === type);
      const available = [...new Set(ofType.map((s) => s.groupNumber))].sort((a, b) => a - b);
      const given = entry[field];
      const what = type === "Lecture" ? "group" : type.toLowerCase();
      const whats = type === "Lecture" ? "groups" : `${type.toLowerCase()}s`;

      if (available.length === 0) {
        if (isGiven(given)) problems.push(`${code} has no ${type === "Lecture" ? "lectures" : whats}. Remove ${field}.`);
        return;
      }
      let number;
      if (isGiven(given)) number = toWholeNumber(given);
      else if (available.length === 1) number = available[0];
      else number = fallback;

      if (number === undefined) {
        problems.push(`${code}: choose the ${what} in ${field} (its ${whats}: ${available.join(", ")}${hint}).`);
      } else if (!available.includes(number)) {
        problems.push(`${code} has no ${what} ${Number.isNaN(number) ? given : number} (its ${whats}: ${available.join(", ")}).`);
      } else {
        picked[type] = number;
        chosen.push(...ofType.filter((s) => s.groupNumber === number));
      }
    };
    pickNumber("Tutorial", groupNumber);
    pickNumber("Lab", groupNumber);
    // The group the chosen tutorial / lab belongs to (req 22 stores it on their sessions); otherwise the
    // only lecture group meant for this major and semester (its sessions' eligibleGroups).
    const linked = chosen.find((s) => s.type !== "Lecture" && s.lectureGroup !== undefined && s.lectureGroup !== null);
    const isForUs = (s) => (s.eligibleGroups || []).some((g) => g.major === major && g.semester === semester);
    const meantForUs = [...new Set((offering.slots || []).filter((s) => s.type === "Lecture" && isForUs(s)).map((s) => s.groupNumber))];
    const hint = meantForUs.length > 1 ? `; for ${major} semester ${semester}: ${meantForUs.sort((a, b) => a - b).join(", ")}` : "";
    pickNumber("Lecture", linked?.lectureGroup ?? (meantForUs.length === 1 ? meantForUs[0] : undefined), hint);

    // Warn (don't block) when the lecture group isn't meant for this major and semester, or when a
    // tutorial or lab is paired with a group it doesn't belong to.
    const lecture = chosen.find((s) => s.type === "Lecture" && Array.isArray(s.eligibleGroups) && s.eligibleGroups.length > 0);
    if (lecture && MAJORS.includes(major) && semester && !isForUs(lecture)) {
      const forWhom = lecture.eligibleGroups.map((g) => `${g.major} semester ${g.semester}`).join(", ");
      warnings.push(`${code}: group ${lecture.groupNumber}'s lectures are for ${forWhom}, not ${major} semester ${semester}.`);
    }
    if (picked.Lecture !== undefined) {
      for (const type of ["Tutorial", "Lab"]) {
        const session = chosen.find((s) => s.type === type && s.lectureGroup !== undefined && s.lectureGroup !== null);
        if (session && session.lectureGroup !== picked.Lecture) {
          warnings.push(
            `${code}: ${type.toLowerCase()} ${session.groupNumber} belongs to group ${session.lectureGroup}, but this template uses group ${picked.Lecture}'s lectures.`
          );
        }
      }
    }

    courses.push({ offering, groups: picked, slots: chosen });
  });

  // The group attends every chosen slot, so no two may overlap in time.
  const all = courses.flatMap((c) => c.slots.map((slot) => ({ slot, code: c.offering.course.courseCode })));
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i];
      const b = all[j];
      if (overlaps(a.slot, b.slot)) {
        problems.push(
          `Timetable clash on ${a.slot.day}: ${slotName(a.code, a.slot)} (${a.slot.startTime}–${a.slot.endTime}) ` +
            `overlaps ${slotName(b.code, b.slot)} (${b.slot.startTime}–${b.slot.endTime}).`
        );
      }
    }
  }

  if (problems.length > 0) throw httpError(400, problems.join(" "));
  return { academicTerm, major, semester, groupNumber, courses, warnings };
}

// How many normal students are assigned to this template's group: their schedule (req 30) is in the
// same term with the same group number, and they are in the template's major and semester.
async function countAssignedStudents(template) {
  const schedules = await NormalStudentSchedule.find({ academicTerm: template.academicTerm, groupNumber: template.groupNumber })
    .select("student")
    .populate("student", "major currentSemester")
    .lean();
  return schedules.filter((s) => s.student && s.student.major === template.major && s.student.currentSemester === template.semester).length;
}

// 409 when another template of the term already has this major, semester and group.
async function rejectDuplicate(input, ownId) {
  const filter = { academicTerm: input.academicTerm._id, major: input.major, semester: input.semester, groupNumber: input.groupNumber };
  if (ownId) filter._id = { $ne: ownId };
  const existing = await StandardScheduleTemplate.findOne(filter).select("_id").lean();
  if (existing) {
    const term = `${input.academicTerm.season} ${input.academicTerm.year}`;
    throw httpError(
      409,
      `${term} already has a template for ${input.major} semester ${input.semester} group ${input.groupNumber}. Update that template instead (req 29).`
    );
  }
}

// The checked courses (from readTemplateInput) as the template stores them: course, offering and slot refs.
const toStoredCourses = (courses) =>
  courses.map(({ offering, slots }) => ({
    course: offering.course._id,
    offering: offering._id,
    slots: slots.map((slot) => ({ slotId: slot._id, type: slot.type })),
  }));

// A saved template's courses in the request-body form ({ offering, lectureGroup, tutorialGroup, labGroup }),
// so an update that doesn't send `courses` re-checks the courses it already has.
async function storedCoursesAsInput(template) {
  const offerings = await CourseOffering.find({ _id: { $in: template.courses.map((c) => c.offering) } }).select("slots").lean();
  const slotById = new Map(offerings.flatMap((o) => (o.slots || []).map((s) => [String(s._id), s])));
  return template.courses.map((entry) => {
    const row = { offering: String(entry.offering) };
    for (const ref of entry.slots) {
      const slot = slotById.get(String(ref.slotId));
      if (slot) row[GROUP_FIELDS[slot.type]] = slot.groupNumber;
    }
    return row;
  });
}

// The response shape: the template with each course's details, the full slot details, the total
// credit hours, a Saturday-to-Friday weekly view (like req 31) so the frontend can show it at once,
// and how many normal students are assigned to the group (req 30).
async function toTemplateView(templateId) {
  const template = await StandardScheduleTemplate.findById(templateId)
    .populate("academicTerm", "year season")
    .populate("courses.course", "courseCode courseName creditHours")
    .populate("courses.offering", "slots")
    .lean();

  const weekly = Object.fromEntries(DAY_ORDER.map((d) => [d, []]));
  let totalCreditHours = 0;
  const courses = template.courses.map((entry) => {
    const slots = entry.slots
      .map((ref) => (entry.offering?.slots || []).find((s) => String(s._id) === String(ref.slotId)))
      .filter(Boolean)
      .map((s) => ({ slotId: s._id, type: s.type, groupNumber: s.groupNumber, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room }))
      .sort((a, b) => SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type) || DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
    slots.forEach((slot) => (weekly[slot.day] ??= []).push({ courseCode: entry.course.courseCode, courseName: entry.course.courseName, ...slot }));
    totalCreditHours += entry.course.creditHours || 0;
    // The chosen group numbers, e.g. { lecture: 2, tutorial: 23, lab: null } for a course without labs.
    const groupOf = (type) => slots.find((s) => s.type === type)?.groupNumber ?? null;
    const groups = { lecture: groupOf("Lecture"), tutorial: groupOf("Tutorial"), lab: groupOf("Lab") };
    return { course: entry.course, offering: entry.offering?._id, groups, slots };
  });
  Object.values(weekly).forEach((list) => list.sort((a, b) => a.startTime.localeCompare(b.startTime)));

  return {
    _id: template._id,
    academicTerm: template.academicTerm,
    major: template.major,
    semester: template.semester,
    groupNumber: template.groupNumber,
    courses,
    totalCreditHours,
    weekly,
    assignedStudents: await countAssignedStudents({ ...template, academicTerm: template.academicTerm._id }),
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

// POST /api/scheduleTemplates — req 28 — Create a template for a major+semester+group.
// Body: { academicTerm, major: "CS" | "DMET", semester: 1-10, groupNumber: 1-99 (the study group, e.g. 23),
//         courses: [{ offering: <offering id>, lectureGroup, tutorialGroup, labGroup }] }
// Per course, the group (lectureGroup), tutorial number and lab number the study group attends (only
// the types the offering has). tutorialGroup and labGroup default to groupNumber (tutorial 23 / lab 23
// for study group 23); lectureGroup defaults to the only group, else to the group the chosen tutorial
// or lab belongs to (req 22), else to the only group meant for this major and semester. A lecture group
// meant for other majors/semesters, or a tutorial paired with another group, is allowed but listed in warnings.
// Every weekly session of a chosen group is included (two lectures a week, a double lab).
// The course itself is taken from the offering, so the two can never mismatch.
// 201 -> the template (see toTemplateView) plus warnings: [String]. 400 -> every problem in one message.
// 409 -> this term already has a template for that major, semester and group.
async function createTemplate(req, res) {
  const input = await readTemplateInput(req.body || {});
  await rejectDuplicate(input);

  const template = await StandardScheduleTemplate.create({
    academicTerm: input.academicTerm._id,
    major: input.major,
    semester: input.semester,
    groupNumber: input.groupNumber,
    courses: toStoredCourses(input.courses),
  });

  res.status(201).json({ success: true, data: { ...(await toTemplateView(template._id)), warnings: input.warnings }, error: null });
}

const EDITABLE_FIELDS = ["academicTerm", "major", "semester", "groupNumber", "courses"];

// PATCH /api/scheduleTemplates/:id — req 29 — Update a template.
// Body: any of the req 28 fields; only the ones sent change. `courses`, when sent, is the full new
// list (same form as req 28), so a course can be added, removed or moved to other groups.
// The result is checked exactly like a new template (same term, published offerings open to the
// major and semester, existing groups, no course twice, no clashes).
// The group's term, major, semester and number can't change while normal students are assigned to
// it (their schedules point at this group); its courses can. Students keep the schedule they were
// given until they are reassigned (req 30); the response's assignedStudents says how many there are.
// 200 -> the updated template plus warnings: [String]. 400 -> bad id, nothing to change, or every problem in one message.
// 404 -> no such template. 409 -> students are assigned (for a group change) or the group already exists.
async function updateTemplate(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid template id");

  const template = await StandardScheduleTemplate.findById(id).lean();
  if (!template) throw httpError(404, "Schedule template not found");

  const body = req.body || {};
  const sent = EDITABLE_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (sent.length === 0) throw httpError(400, `Send at least one field to change: ${EDITABLE_FIELDS.join(", ")}.`);

  const current = {
    academicTerm: String(template.academicTerm),
    major: template.major,
    semester: template.semester,
    groupNumber: template.groupNumber,
    courses: sent.includes("courses") ? [] : await storedCoursesAsInput(template),
  };
  const input = await readTemplateInput({ ...current, ...Object.fromEntries(sent.map((field) => [field, body[field]])) });

  const groupChanged =
    String(input.academicTerm._id) !== String(template.academicTerm) ||
    input.major !== template.major ||
    input.semester !== template.semester ||
    input.groupNumber !== template.groupNumber;
  if (groupChanged) {
    const assigned = await countAssignedStudents(template);
    if (assigned > 0) {
      throw httpError(
        409,
        `${assigned} normal student(s) are assigned to ${template.major} semester ${template.semester} group ${template.groupNumber}. ` +
          "Move them to another group first (req 30); only then can this group's term, major, semester or number change. Its courses can still be updated."
      );
    }
    await rejectDuplicate(input, template._id);
  }

  await StandardScheduleTemplate.updateOne(
    { _id: template._id },
    {
      academicTerm: input.academicTerm._id,
      major: input.major,
      semester: input.semester,
      groupNumber: input.groupNumber,
      courses: toStoredCourses(input.courses),
    }
  );

  res.status(200).json({ success: true, data: { ...(await toTemplateView(template._id)), warnings: input.warnings }, error: null });
}

// GET /api/scheduleTemplates — no req # (needed by req 28-30) — List a term's templates.
// Query: ?academicTerm=<id> (default: the current term), optional &major=CS|DMET and &semester=1-10.
// 200 -> { academicTerm: { _id, year, season }, templates: [{ _id, major, semester, groupNumber,
//          courses: [{ course: { _id, courseCode, courseName, creditHours }, groups: { lecture, tutorial, lab } }],
//          totalCreditHours, assignedStudents, updatedAt }] }, sorted by major, semester, then group number.
// A summary per group; GET /:id has the full sessions and weekly view.
async function listTemplates(req, res) {
  const { academicTerm, major, semester } = req.query;

  let term;
  if (academicTerm) {
    if (!mongoose.isValidObjectId(academicTerm)) throw httpError(400, "Invalid academicTerm id");
    term = await AcademicTerm.findById(academicTerm).select("year season").lean();
    if (!term) throw httpError(404, "Academic term not found");
  } else {
    term = await getCurrentTerm();
    if (!term) throw httpError(404, "No academic terms exist yet");
  }

  const filter = { academicTerm: term._id };
  if (major !== undefined && major !== "") {
    const value = String(major).trim().toUpperCase();
    if (!MAJORS.includes(value)) throw httpError(400, `major must be one of: ${MAJORS.join(", ")}`);
    filter.major = value;
  }
  if (semester !== undefined && semester !== "") {
    const value = toWholeNumber(semester);
    if (!(value >= MIN_SEMESTER && value <= MAX_SEMESTER)) throw httpError(400, `semester must be a whole number from ${MIN_SEMESTER} to ${MAX_SEMESTER}`);
    filter.semester = value;
  }

  const [templates, schedules] = await Promise.all([
    StandardScheduleTemplate.find(filter)
      .populate("courses.course", "courseCode courseName creditHours")
      .populate("courses.offering", "slots")
      .lean(),
    NormalStudentSchedule.find({ academicTerm: term._id }).select("student groupNumber").populate("student", "major currentSemester").lean(),
  ]);

  // Assigned students per group, counted once for the whole term.
  const assigned = new Map();
  for (const s of schedules) {
    if (!s.student) continue;
    const key = `${s.student.major}-${s.student.currentSemester}-${s.groupNumber}`;
    assigned.set(key, (assigned.get(key) || 0) + 1);
  }

  const data = templates
    .map((t) => {
      const courses = t.courses.map((entry) => {
        const slots = entry.slots.map((ref) => (entry.offering?.slots || []).find((s) => String(s._id) === String(ref.slotId))).filter(Boolean);
        const groupOf = (type) => slots.find((s) => s.type === type)?.groupNumber ?? null;
        return { course: entry.course, groups: { lecture: groupOf("Lecture"), tutorial: groupOf("Tutorial"), lab: groupOf("Lab") } };
      });
      return {
        _id: t._id,
        major: t.major,
        semester: t.semester,
        groupNumber: t.groupNumber,
        courses,
        totalCreditHours: courses.reduce((sum, c) => sum + (c.course?.creditHours || 0), 0),
        assignedStudents: assigned.get(`${t.major}-${t.semester}-${t.groupNumber}`) || 0,
        updatedAt: t.updatedAt,
      };
    })
    .sort((a, b) => a.major.localeCompare(b.major) || a.semester - b.semester || a.groupNumber - b.groupNumber);

  res.status(200).json({ success: true, data: { academicTerm: term, templates: data }, error: null });
}

// GET /api/scheduleTemplates/:id — no req # (needed by req 28-30) — One template in full.
// 200 -> the same shape create (req 28) and update (req 29) return: courses with every session,
// totalCreditHours, the weekly view and assignedStudents. 400 bad id, 404 not found.
async function getTemplate(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid template id");
  const exists = await StandardScheduleTemplate.exists({ _id: id });
  if (!exists) throw httpError(404, "Schedule template not found");
  res.status(200).json({ success: true, data: await toTemplateView(id), error: null });
}

const MAX_STUDENTS_PER_REQUEST = 300;
const STUDENT_ID = /^\d{2}-\d{4,5}$/; // GUC student ID, e.g. 53-11010
const studentLabel = (s) => `${s.fullName} (${s.studentId || s._id})`;

// POST /api/scheduleTemplates/:id/assign-students — req 30 — Assign/reassign Normal Students to this group; snapshots the template into NormalStudentSchedule.
// Body: { students: [<user id> or <GUC student ID like "53-11010">, ...] }
// Every student gets a personal copy of the template as their schedule for the template's term:
//  - "assigned":   they had no schedule in that term yet;
//  - "reassigned": they were in another group; their old seats are released;
//  - "refreshed":  they were already in this group, but the template changed since (req 29);
//  - "unchanged":  they were already in this group with the same sessions.
// The students must be active normal students in the template's major and semester. The template
// must be usable: every offering published (req 27) and every session still there.
// Seats: every session's assignedCount / remainingCapacity changes with the students who join or
// leave it, all or nothing. If a session hasn't enough seats left, nothing changes (409).
// 200 -> { template, results: [{ student, action, fromGroup }], assignedStudents }.
// 400 -> bad id or body, or students who can't join (all listed). 404 -> no such template.
// 409 -> the template is out of date, or not enough seats.
async function assignStudentsToGroup(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid template id");

  const template = await StandardScheduleTemplate.findById(id)
    .populate("academicTerm", "year season")
    .populate("courses.course", "courseCode")
    .populate("courses.offering", "publicationStatus slots")
    .lean();
  if (!template) throw httpError(404, "Schedule template not found");
  const groupName = `${template.major} semester ${template.semester} group ${template.groupNumber}`;

  // 1. The template must still be usable (req 27 blocks unpublishing it, req 25/26 may change sessions).
  const outdated = [];
  if (template.courses.length === 0) outdated.push("it has no courses");
  const newSlots = []; // { offeringId, slot, code }
  for (const entry of template.courses) {
    const code = entry.course?.courseCode || "A course";
    if (!entry.offering) {
      outdated.push(`${code}'s offering no longer exists`);
      continue;
    }
    if (entry.offering.publicationStatus !== "Published") outdated.push(`${code}'s offering is not published`);
    for (const ref of entry.slots) {
      const slot = (entry.offering.slots || []).find((s) => String(s._id) === String(ref.slotId));
      if (slot) newSlots.push({ offeringId: entry.offering._id, slot, code });
      else outdated.push(`a ${String(ref.type).toLowerCase()} session of ${code} no longer exists`);
    }
  }
  if (outdated.length > 0) {
    throw httpError(409, `${groupName}'s template can't be used: ${outdated.join("; ")}. Update the template first (req 29).`);
  }

  // 2. The students: active normal students of the template's major and semester. All or nothing.
  const raw = Array.isArray(req.body?.students) ? req.body.students : null;
  if (!raw || raw.length === 0) throw httpError(400, "students must list at least one student (user id or GUC student ID like 53-11010).");
  if (raw.length > MAX_STUDENTS_PER_REQUEST) throw httpError(400, `Assign at most ${MAX_STUDENTS_PER_REQUEST} students at a time.`);

  const problems = [];
  const keys = [...new Set(raw.map((v) => String(v ?? "").trim()))];
  const userIds = keys.filter((k) => mongoose.isValidObjectId(k));
  const gucIds = keys.filter((k) => STUDENT_ID.test(k));
  keys.filter((k) => !mongoose.isValidObjectId(k) && !STUDENT_ID.test(k)).forEach((k) => problems.push(`"${k}" is not a user id or a GUC student ID.`));

  const found = await User.find({ $or: [{ _id: { $in: userIds } }, { studentId: { $in: gucIds } }] })
    .select("fullName studentId role isActive major currentSemester")
    .lean();
  for (const key of [...userIds, ...gucIds]) {
    if (!found.some((u) => String(u._id) === key || u.studentId === key)) problems.push(`No student has the id ${key}.`);
  }
  const students = [...new Map(found.map((u) => [String(u._id), u])).values()];
  for (const s of students) {
    if (s.role !== "NormalStudent") {
      problems.push(`${studentLabel(s)} is not a normal student${s.role === "AdvisingStudent" ? " (advising students get their schedule from their advisor)" : ""}.`);
    } else if (!s.isActive) {
      problems.push(`${studentLabel(s)}'s account is deactivated.`);
    } else if (s.major !== template.major || s.currentSemester !== template.semester) {
      problems.push(`${studentLabel(s)} is ${s.major} semester ${s.currentSemester}, but this group is ${template.major} semester ${template.semester}.`);
    }
  }
  if (problems.length > 0) throw httpError(400, problems.join(" "));

  // 3. What changes per student, and the net seat change per session.
  const existing = await NormalStudentSchedule.find({ academicTerm: template.academicTerm._id, student: { $in: students.map((s) => s._id) } }).lean();
  const scheduleOf = new Map(existing.map((s) => [String(s.student), s]));
  const newKey = newSlots.map((n) => String(n.slot._id)).sort().join("|");
  const delta = new Map(); // slotId -> { offeringId, delta }
  const bump = (offeringId, slotId, by) => {
    const key = String(slotId);
    const entry = delta.get(key) || { offeringId, slotId, delta: 0 };
    entry.delta += by;
    delta.set(key, entry);
  };

  const results = students.map((student) => {
    const old = scheduleOf.get(String(student._id));
    const oldRefs = old ? old.courses.flatMap((c) => c.slots.map((ref) => ({ offeringId: c.offering, slotId: ref.slotId }))) : [];
    const sameSessions = old && oldRefs.map((r) => String(r.slotId)).sort().join("|") === newKey;
    let action = "assigned";
    if (old) action = old.groupNumber !== template.groupNumber ? "reassigned" : sameSessions ? "unchanged" : "refreshed";
    if (action !== "unchanged") {
      oldRefs.forEach((r) => bump(r.offeringId, r.slotId, -1));
      newSlots.forEach((n) => bump(n.offeringId, n.slot._id, +1));
    }
    return { student, action, fromGroup: old && old.groupNumber !== template.groupNumber ? old.groupNumber ?? null : null };
  });

  // 4. Enough seats? Say exactly which sessions are short before changing anything.
  const short = [];
  for (const n of newSlots) {
    const need = delta.get(String(n.slot._id))?.delta || 0;
    if (need > 0 && (n.slot.remainingCapacity ?? 0) < need) {
      short.push(`${slotName(n.code, n.slot)} (${n.slot.day} ${n.slot.startTime}) has ${n.slot.remainingCapacity ?? 0} seat(s) left but ${need} student(s) need one`);
    }
  }
  if (short.length > 0) throw httpError(409, `Not enough seats, so nobody was assigned: ${short.join("; ")}.`);

  const seats = await CapacityService.applySeatChanges([...delta.values()]);
  if (!seats.ok) {
    throw httpError(409, "A session filled up while assigning (someone else just took the last seats). Nobody was assigned; try again.");
  }

  // 5. Each student's schedule becomes a copy of the template.
  const courses = template.courses.map((entry) => ({
    course: entry.course._id,
    offering: entry.offering._id,
    slots: entry.slots.map((ref) => ({ slotId: ref.slotId, type: ref.type })),
  }));
  const writes = results
    .filter((r) => r.action !== "unchanged")
    .map((r) => ({
      updateOne: {
        filter: { student: r.student._id, academicTerm: template.academicTerm._id },
        update: { $set: { groupNumber: template.groupNumber, courses, status: "Schedule Assigned" } },
        upsert: true,
      },
    }));
  if (writes.length > 0) await NormalStudentSchedule.bulkWrite(writes);

  res.status(200).json({
    success: true,
    data: {
      template: { _id: template._id, academicTerm: template.academicTerm, major: template.major, semester: template.semester, groupNumber: template.groupNumber },
      results: results.map((r) => ({
        student: { _id: r.student._id, fullName: r.student.fullName, studentId: r.student.studentId },
        action: r.action,
        fromGroup: r.fromGroup,
      })),
      assignedStudents: await countAssignedStudents({ ...template, academicTerm: template.academicTerm._id }),
    },
    error: null,
  });
}

module.exports = {
  listTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  assignStudentsToGroup,
};
