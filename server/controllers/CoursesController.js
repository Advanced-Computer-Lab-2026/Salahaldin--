/**
 * controllers/CoursesController.js
 *
 * Request handlers for the `courses` resource: Course catalogue CRUD + CSV
 * import (req 18-21, 128). Each handler is wired to its method, path and
 * role guard in routes/CoursesRoutes.js, mounted at /api/courses.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const TranscriptEntry = require("../models/TranscriptEntry");
const SlotChangeRequest = require("../models/SlotChangeRequest");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const ExitExamRequest = require("../models/ExitExamRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const GraduationPlan = require("../models/GraduationPlan");

const COURSE_TYPES = ["Core", "Elective", "Huma"];
const MAJORS = ["CS", "DMET"];
const SEASONS = ["Winter", "Spring", "Summer"];
const MIN_CREDIT_HOURS = 1;
const MAX_CREDIT_HOURS = 20;
const MIN_SEMESTER = 1;
const MAX_SEMESTER = 10;
const MAX_NAME_LENGTH = 120;

// Letters, optional space, 3-4 digits, as in the curriculum sheet: "CSEN 102", "CHEMp 102", "DMET 1001".
const CODE_PATTERN = /^([A-Za-z]{2,8})\s*(\d{3,4})$/;
// Course codes are compared ignoring case, so "csen 102" and "CSEN 102" count as the same course.
const IGNORE_CASE = { locale: "en", strength: 2 };

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// " csen102 " -> "CSEN 102", "CSEN   102" -> "CSEN 102". Returns null when the value isn't a course code.
// Letters are stored in capitals, so the curriculum's "CHEMp 102" is saved as "CHEMP 102".
function normalizeCode(value) {
  if (typeof value !== "string") return null;
  const match = value.trim().match(CODE_PATTERN);
  return match ? `${match[1].toUpperCase()} ${match[2]}` : null;
}

// Accepts 3 or "3"; anything else (3.5, "", "abc", true) becomes NaN.
function toWholeNumber(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : NaN;
  if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) return Number(value);
  return NaN;
}

// Accepts a single value or an array; matches allowed values ignoring case and drops duplicates.
function pickAllowed(value, allowed) {
  const list = Array.isArray(value) ? value : value === undefined || value === null || value === "" ? [] : [value];
  const picked = [];
  for (const item of list) {
    const match = typeof item === "string" && allowed.find((a) => a.toLowerCase() === item.trim().toLowerCase());
    if (!match) return null; // one unknown value makes the whole field invalid
    if (!picked.includes(match)) picked.push(match);
  }
  return picked;
}

// Checks every field of a course (req 18) and returns the cleaned values.
// Collects all problems first and throws one 400 listing them, so the admin fixes everything in one go.
// Reusable by updateCourse (req 20) and importCoursesCsv (req 128).
function readCourseInput(body) {
  const problems = [];

  const courseCode = normalizeCode(body.courseCode);
  if (!courseCode) problems.push("Course code must look like CSEN 102 (2-8 letters, then a 3-4 digit number).");

  const courseName = typeof body.courseName === "string" ? body.courseName.trim().replace(/\s+/g, " ") : "";
  if (!courseName) problems.push("Course name is required.");
  else if (courseName.length > MAX_NAME_LENGTH) problems.push(`Course name must be at most ${MAX_NAME_LENGTH} characters.`);

  const creditHours = toWholeNumber(body.creditHours);
  if (!(creditHours >= MIN_CREDIT_HOURS && creditHours <= MAX_CREDIT_HOURS)) {
    problems.push(`Credit hours must be a whole number from ${MIN_CREDIT_HOURS} to ${MAX_CREDIT_HOURS}.`);
  }

  const [courseType] = pickAllowed(body.courseType, COURSE_TYPES) || [];
  if (!courseType || Array.isArray(body.courseType)) {
    problems.push(`Course type must be one of: ${COURSE_TYPES.join(", ")}.`);
  }

  const facultyMajor = pickAllowed(body.facultyMajor, MAJORS);
  if (!facultyMajor || facultyMajor.length === 0) {
    problems.push(`Faculty/major must include at least one of: ${MAJORS.join(", ")}.`);
  }

  const recommendedSemester = toWholeNumber(body.recommendedSemester);
  if (!(recommendedSemester >= MIN_SEMESTER && recommendedSemester <= MAX_SEMESTER)) {
    problems.push(`Recommended semester must be a whole number from ${MIN_SEMESTER} to ${MAX_SEMESTER}.`);
  }

  const offeringSeason = pickAllowed(body.offeringSeason, SEASONS);
  if (!offeringSeason || offeringSeason.length === 0) {
    problems.push(`Offering season must include at least one of: ${SEASONS.join(", ")}.`);
  }

  // Prerequisites are sent as course codes; they are turned into course ids later.
  const rawPrerequisites = body.prerequisites === undefined || body.prerequisites === null ? [] : body.prerequisites;
  const prerequisiteCodes = [];
  if (!Array.isArray(rawPrerequisites)) {
    problems.push("Prerequisites must be a list of course codes.");
  } else {
    for (const raw of rawPrerequisites) {
      const code = normalizeCode(raw);
      if (!code) {
        problems.push(`Prerequisite "${raw}" is not a valid course code.`);
      } else if (courseCode && code.toLowerCase() === courseCode.toLowerCase()) {
        problems.push("A course cannot be its own prerequisite.");
      } else if (!prerequisiteCodes.some((c) => c.toLowerCase() === code.toLowerCase())) {
        prerequisiteCodes.push(code);
      }
    }
  }

  if (problems.length > 0) throw httpError(400, problems.join(" "));

  return {
    courseCode,
    courseName,
    creditHours,
    courseType,
    facultyMajor,
    recommendedSemester,
    offeringSeason,
    prerequisiteCodes,
  };
}

// Turns prerequisite course codes into course ids. Every prerequisite must already be in the catalogue.
async function resolvePrerequisites(codes) {
  if (codes.length === 0) return [];
  const found = await Course.find({ courseCode: { $in: codes } })
    .collation(IGNORE_CASE)
    .select("_id courseCode")
    .lean();
  const idByCode = new Map(found.map((c) => [c.courseCode.toLowerCase(), c._id]));
  const missing = codes.filter((code) => !idByCode.has(code.toLowerCase()));
  if (missing.length > 0) {
    throw httpError(
      400,
      `These prerequisites are not in the course catalogue yet: ${missing.join(", ")}. Create them first.`
    );
  }
  // Keep the order the codes were given in, so an update that doesn't touch prerequisites leaves them as they were.
  return codes.map((code) => idByCode.get(code.toLowerCase()));
}

// POST /api/courses — req 18 — Create a catalogue course.
// Body: { courseCode, courseName, creditHours, courseType, facultyMajor[], recommendedSemester,
// offeringSeason[], prerequisites[] (course codes) }. Electives are ordinary courses with courseType "Elective".
async function createCourse(req, res) {
  const input = readCourseInput(req.body || {});

  const existing = await Course.findOne({ courseCode: input.courseCode }).collation(IGNORE_CASE).lean();
  if (existing) throw httpError(409, `A course with code ${existing.courseCode} already exists in the catalogue.`);

  const prerequisites = await resolvePrerequisites(input.prerequisiteCodes);

  const course = await Course.create({
    courseCode: input.courseCode,
    courseName: input.courseName,
    creditHours: input.creditHours,
    courseType: input.courseType,
    facultyMajor: input.facultyMajor,
    recommendedSemester: input.recommendedSemester,
    offeringSeason: input.offeringSeason,
    prerequisites,
  });
  await course.populate("prerequisites", "courseCode courseName");

  res.status(201).json({ success: true, data: course, error: null });
}

// Every field req 19 lists for a course. Prerequisites are shown with their code and name, not just ids.
const CATALOGUE_FIELDS =
  "courseCode courseName creditHours courseType facultyMajor recommendedSemester offeringSeason prerequisites createdAt updatedAt";
const PREREQUISITE_FIELDS = "courseCode courseName";

// GET /api/courses — req 19 — List/view the catalogue.
// Returns a plain array (electives included, courseType "Elective"), ordered like the curriculum sheet:
// by recommended semester, then course code. The req 22 course picker uses this same list.
async function listCourses(req, res) {
  const courses = await Course.find()
    .select(CATALOGUE_FIELDS)
    .populate("prerequisites", PREREQUISITE_FIELDS)
    .sort({ recommendedSemester: 1, courseCode: 1 })
    .lean();
  res.json({ success: true, data: courses, error: null });
}

// GET /api/courses/:id — req 19 — The details of one course.
async function getCourse(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid course id");
  const course = await Course.findById(id).select(CATALOGUE_FIELDS).populate("prerequisites", PREREQUISITE_FIELDS).lean();
  if (!course) throw httpError(404, "Course not found");
  res.json({ success: true, data: course, error: null });
}

// The fields an update may change (req 20). Anything else in the body is ignored.
const EDITABLE_FIELDS = [
  "courseCode",
  "courseName",
  "creditHours",
  "courseType",
  "facultyMajor",
  "recommendedSemester",
  "offeringSeason",
  "prerequisites",
];

// Would giving `courseId` these prerequisites create a loop (A needs B and B needs A, directly or through
// other courses)? Then nobody could ever take those courses. Returns the looping chain of codes, or null.
async function findPrerequisiteLoop(courseId, courseCode, prerequisiteIds) {
  const all = await Course.find().select("courseCode prerequisites").lean();
  const byId = new Map(all.map((c) => [String(c._id), c]));
  const target = String(courseId);
  const stack = prerequisiteIds.map((id) => ({ id: String(id), chain: [courseCode, byId.get(String(id))?.courseCode] }));
  const visited = new Set();
  while (stack.length > 0) {
    const { id, chain } = stack.pop();
    if (id === target) return [...chain.slice(0, -1), courseCode];
    if (visited.has(id)) continue;
    visited.add(id);
    for (const next of byId.get(id)?.prerequisites || []) {
      stack.push({ id: String(next), chain: [...chain, byId.get(String(next))?.courseCode] });
    }
  }
  return null;
}

// PATCH /api/courses/:id — req 20 — Update a catalogue course.
// Body: any of EDITABLE_FIELDS (same formats as req 18; prerequisites are course codes). Fields not sent
// keep their current values, then the whole course is re-checked with the req 18 rules.
async function updateCourse(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid course id");

  const body = req.body || {};
  const sent = EDITABLE_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (sent.length === 0) throw httpError(400, `Send at least one field to update: ${EDITABLE_FIELDS.join(", ")}.`);

  const course = await Course.findById(id).populate("prerequisites", "courseCode").lean();
  if (!course) throw httpError(404, "Course not found");

  const current = {
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: course.creditHours,
    courseType: course.courseType,
    facultyMajor: course.facultyMajor,
    recommendedSemester: course.recommendedSemester,
    offeringSeason: course.offeringSeason,
    prerequisites: (course.prerequisites || []).filter(Boolean).map((p) => p.courseCode),
  };
  const changes = Object.fromEntries(sent.map((field) => [field, body[field]]));
  const input = readCourseInput({ ...current, ...changes });

  const duplicate = await Course.findOne({ _id: { $ne: course._id }, courseCode: input.courseCode })
    .collation(IGNORE_CASE)
    .lean();
  if (duplicate) throw httpError(409, `A course with code ${duplicate.courseCode} already exists in the catalogue.`);

  const prerequisites = await resolvePrerequisites(input.prerequisiteCodes);
  const loop = await findPrerequisiteLoop(course._id, input.courseCode, prerequisites);
  if (loop) throw httpError(400, `This would make the prerequisites go in a circle: ${loop.join(" → ")}.`);

  await Course.updateOne(
    { _id: course._id },
    {
      $set: {
        courseCode: input.courseCode,
        courseName: input.courseName,
        creditHours: input.creditHours,
        courseType: input.courseType,
        facultyMajor: input.facultyMajor,
        recommendedSemester: input.recommendedSemester,
        offeringSeason: input.offeringSeason,
        prerequisites,
      },
    },
    { runValidators: true }
  );

  const updated = await Course.findById(course._id).select(CATALOGUE_FIELDS).populate("prerequisites", PREREQUISITE_FIELDS).lean();
  res.json({ success: true, data: updated, error: null });
}

// Every place another record points at a course. A course that is still used by any of them can't be
// deleted (req 21): transcripts, schedules, offerings or requests would be left pointing at a course that
// no longer exists. [label, model, filter]
const COURSE_REFERENCES = [
  ["course offering(s)", CourseOffering, (id) => ({ course: id })],
  ["schedule template(s)", StandardScheduleTemplate, (id) => ({ "courses.course": id })],
  ["normal student schedule(s)", NormalStudentSchedule, (id) => ({ "courses.course": id })],
  ["advising student schedule(s)", AdvisingStudentSchedule, (id) => ({ "courses.course": id })],
  ["transcript entr(ies)", TranscriptEntry, (id) => ({ course: id })],
  ["slot-change request(s)", SlotChangeRequest, (id) => ({ course: id })],
  ["mandatory-course removal request(s)", MandatoryCourseRemovalRequest, (id) => ({ course: id })],
  ["exit-exam request(s)", ExitExamRequest, (id) => ({ course: id })],
  ["extra-hours request(s)", ExtraHoursRequest, (id) => ({ $or: [{ "courses.course": id }, { "itemizedCost.course": id }] })],
  ["graduation plan(s)", GraduationPlan, (id) => ({ $or: [{ "courseAssignments.course": id }, { exitExamCourse: id }] })],
];

// Lists everything that still uses the course, e.g. ["prerequisite of CSEN 401, CSEN 503", "2 course offering(s)"].
async function findCourseUsage(courseId) {
  const [dependents, ...counts] = await Promise.all([
    Course.find({ prerequisites: courseId }).select("courseCode").sort({ courseCode: 1 }).lean(),
    ...COURSE_REFERENCES.map(([, Model, filter]) => Model.countDocuments(filter(courseId))),
  ]);
  const uses = [];
  if (dependents.length > 0) uses.push(`prerequisite of ${dependents.map((c) => c.courseCode).join(", ")}`);
  COURSE_REFERENCES.forEach(([label], i) => {
    if (counts[i] > 0) uses.push(`${counts[i]} ${label}`);
  });
  return uses;
}

// DELETE /api/courses/:id — req 21 — Delete a catalogue course.
// Only a course that nothing uses can be deleted; otherwise 409 says exactly where it is still used.
async function deleteCourse(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid course id");

  const course = await Course.findById(id).select("courseCode courseName").lean();
  if (!course) throw httpError(404, "Course not found");

  const uses = await findCourseUsage(course._id);
  if (uses.length > 0) {
    throw httpError(
      409,
      `${course.courseCode} can't be deleted because it is still in use: ${uses.join("; ")}. ` +
        "Remove those uses first (for a prerequisite, update the other course with req 20)."
    );
  }

  await Course.deleteOne({ _id: course._id });
  res.json({ success: true, data: { id: course._id, courseCode: course.courseCode, courseName: course.courseName }, error: null });
}

// POST /api/courses/import — req 128 — Validate + bulk upsert courses from a CSV; reject the whole file if any row is invalid.
async function importCoursesCsv(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createCourse,
  listCourses,
  getCourse,
  updateCourse,
  deleteCourse,
  importCoursesCsv,
};
