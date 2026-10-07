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
const slotName = (code, slot) => `${code} ${slot.type.toLowerCase()} group ${slot.groupNumber}`;
// "HH:MM" strings compare correctly as text, so two slots overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// Reads and checks a template body (req 28; req 29 can reuse it for updates). Every problem is
// collected and reported in one 400, so the Coordinator can fix them all at once. Returns what the
// template is built from: the term and, per course, its offering, the chosen group numbers and all
// the sessions (slots) of those groups.
async function readTemplateInput(body) {
  const problems = [];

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

    // The chosen groups: one lecture, one tutorial and one lab group (whichever the offering has).
    // A group can meet more than once a week (two lectures, a double lab), so every session of
    // the chosen group is taken. Tutorials and labs default to the template's own group number
    // (study group 23 attends T023 and P023); the lecture group defaults to the only one there is.
    const chosen = [];
    const picked = {};
    for (const type of SLOT_TYPES) {
      const field = GROUP_FIELDS[type];
      const ofType = (offering.slots || []).filter((s) => s.type === type);
      const available = [...new Set(ofType.map((s) => s.groupNumber))].sort((a, b) => a - b);
      const given = entry[field];
      const label = type.toLowerCase();

      if (available.length === 0) {
        if (given !== undefined && given !== null && given !== "") problems.push(`${code} has no ${label} groups. Remove ${field}.`);
        continue;
      }
      let group;
      if (given !== undefined && given !== null && given !== "") group = toWholeNumber(given);
      else if (type !== "Lecture") group = groupNumber;
      else if (available.length === 1) group = available[0];

      if (group === undefined) {
        problems.push(`${code}: choose the lecture group in ${field} (it has lecture groups ${available.join(", ")}).`);
      } else if (!available.includes(group)) {
        problems.push(`${code} has no ${label} group ${Number.isNaN(group) ? given : group} (its ${label} groups: ${available.join(", ")}).`);
      } else {
        picked[type] = group;
        chosen.push(...ofType.filter((s) => s.groupNumber === group));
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
  return { academicTerm, major, semester, groupNumber, courses };
}

// The response shape: the template with each course's details, the full slot details, the total
// credit hours and a Saturday-to-Friday weekly view (like req 31), so the frontend can show it at once.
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
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

// POST /api/scheduleTemplates — req 28 — Create a template for a major+semester+group.
// Body: { academicTerm, major: "CS" | "DMET", semester: 1-10, groupNumber: 1-99 (the study group, e.g. 23),
//         courses: [{ offering: <offering id>, lectureGroup, tutorialGroup, labGroup }] }
// Per course, the group numbers of the lecture, tutorial and lab groups the study group attends
// (only the types the offering has). tutorialGroup and labGroup default to groupNumber (T023/P023
// for study group 23); lectureGroup can be left out when the offering has a single lecture group.
// Every weekly session of a chosen group is included (two lectures a week, a double lab).
// The course itself is taken from the offering, so the two can never mismatch.
// 201 -> the template (see toTemplateView). 400 -> every problem in one message.
// 409 -> this term already has a template for that major, semester and group.
async function createTemplate(req, res) {
  const input = await readTemplateInput(req.body || {});

  const existing = await StandardScheduleTemplate.findOne({
    academicTerm: input.academicTerm._id,
    major: input.major,
    semester: input.semester,
    groupNumber: input.groupNumber,
  }).lean();
  if (existing) {
    const term = `${input.academicTerm.season} ${input.academicTerm.year}`;
    throw httpError(
      409,
      `${term} already has a template for ${input.major} semester ${input.semester} group ${input.groupNumber}. Update that template instead (req 29).`
    );
  }

  const template = await StandardScheduleTemplate.create({
    academicTerm: input.academicTerm._id,
    major: input.major,
    semester: input.semester,
    groupNumber: input.groupNumber,
    courses: input.courses.map(({ offering, slots }) => ({
      course: offering.course._id,
      offering: offering._id,
      slots: slots.map((slot) => ({ slotId: slot._id, type: slot.type })),
    })),
  });

  res.status(201).json({ success: true, data: await toTemplateView(template._id), error: null });
}

// PATCH /api/scheduleTemplates/:id — req 29 — Update a template.
async function updateTemplate(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/scheduleTemplates/:id/assign-students — req 30 — Assign/reassign Normal Students to this group; snapshots the template into NormalStudentSchedule.
async function assignStudentsToGroup(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createTemplate,
  updateTemplate,
  assignStudentsToGroup,
};
