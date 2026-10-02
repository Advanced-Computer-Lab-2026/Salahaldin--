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
  const foundCodes = new Set(found.map((c) => c.courseCode.toLowerCase()));
  const missing = codes.filter((code) => !foundCodes.has(code.toLowerCase()));
  if (missing.length > 0) {
    throw httpError(
      400,
      `These prerequisites are not in the course catalogue yet: ${missing.join(", ")}. Create them first.`
    );
  }
  return found.map((c) => c._id);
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

// PATCH /api/courses/:id — req 20 — Update a catalogue course.
async function updateCourse(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/courses/:id — req 21 — Delete a catalogue course.
async function deleteCourse(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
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
