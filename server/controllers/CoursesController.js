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

// req 128: the CSV columns importCoursesCsv requires (any order; matched by name, not position).
// facultyMajor, offeringSeason and prerequisites are semicolon-separated sub-lists within their
// cell, since a comma already separates CSV columns.
const CSV_COLUMNS = [
  "courseCode",
  "courseName",
  "creditHours",
  "courseType",
  "facultyMajor",
  "recommendedSemester",
  "offeringSeason",
  "prerequisites",
];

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
// no longer exists. [usage key, label, model, filter]; the key is the count GET /:id/usage adds it to.
const COURSE_REFERENCES = [
  ["offerings", "course offering(s)", CourseOffering, (id) => ({ course: id })],
  ["schedules", "schedule template(s)", StandardScheduleTemplate, (id) => ({ "courses.course": id })],
  ["schedules", "normal student schedule(s)", NormalStudentSchedule, (id) => ({ "courses.course": id })],
  ["schedules", "advising student schedule(s)", AdvisingStudentSchedule, (id) => ({ "courses.course": id })],
  ["transcripts", "transcript entr(ies)", TranscriptEntry, (id) => ({ course: id })],
  ["requests", "slot-change request(s)", SlotChangeRequest, (id) => ({ course: id })],
  ["requests", "mandatory-course removal request(s)", MandatoryCourseRemovalRequest, (id) => ({ course: id })],
  ["requests", "exit-exam request(s)", ExitExamRequest, (id) => ({ course: id })],
  ["requests", "extra-hours request(s)", ExtraHoursRequest, (id) => ({ $or: [{ "courses.course": id }, { "itemizedCost.course": id }] })],
  ["graduationPlans", "graduation plan(s)", GraduationPlan, (id) => ({ $or: [{ "courseAssignments.course": id }, { exitExamCourse: id }] })],
];

// Everything that uses the course, read once for both DELETE and GET /:id/usage so the two can never disagree:
// { prerequisiteOf: ["CSEN 401", ...], counts: [number per COURSE_REFERENCES row] }.
async function readCourseUsage(courseId) {
  const [dependents, ...counts] = await Promise.all([
    Course.find({ prerequisites: courseId }).select("courseCode").sort({ courseCode: 1 }).lean(),
    ...COURSE_REFERENCES.map(([, , Model, filter]) => Model.countDocuments(filter(courseId))),
  ]);
  return { prerequisiteOf: dependents.map((c) => c.courseCode), counts };
}

// Why the course can't be deleted, e.g. "... still in use: prerequisite of CSEN 401; 2 course offering(s). ...";
// null when nothing uses it.
function deleteRefusal(course, { prerequisiteOf, counts }) {
  const uses = [];
  if (prerequisiteOf.length > 0) uses.push(`prerequisite of ${prerequisiteOf.join(", ")}`);
  COURSE_REFERENCES.forEach(([, label], i) => {
    if (counts[i] > 0) uses.push(`${counts[i]} ${label}`);
  });
  if (uses.length === 0) return null;
  const prerequisiteHint = prerequisiteOf.length > 0
    ? " For a prerequisite, edit that course and remove this one from its prerequisites."
    : "";
  return `${course.courseCode} can't be deleted because it is still in use: ${uses.join("; ")}. Remove those uses first.${prerequisiteHint}`;
}

async function findCourse(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid course id");
  const course = await Course.findById(id).select("courseCode courseName").lean();
  if (!course) throw httpError(404, "Course not found");
  return course;
}

// GET /api/courses/:id/usage — req 21 — What still uses the course, so the page can disable Delete and say why up front.
// { offerings, schedules, transcripts, requests, graduationPlans, prerequisiteOf: [course codes], canDelete, reason }.
// schedules counts schedule templates and student schedules; requests counts slot-change, mandatory-course removal,
// exit-exam and extra-hours requests. reason is the same text DELETE answers with, or null when canDelete is true.
// These are exactly the checks DELETE runs; DELETE still runs them again, as something may change in between.
async function getCourseUsage(req, res) {
  const course = await findCourse(req.params.id);
  const usage = await readCourseUsage(course._id);
  const totals = { offerings: 0, schedules: 0, transcripts: 0, requests: 0, graduationPlans: 0 };
  COURSE_REFERENCES.forEach(([key], i) => { totals[key] += usage.counts[i]; });
  const reason = deleteRefusal(course, usage);
  res.json({ success: true, data: { ...totals, prerequisiteOf: usage.prerequisiteOf, canDelete: reason === null, reason }, error: null });
}

// DELETE /api/courses/:id — req 21 — Delete a catalogue course.
// Only a course that nothing uses can be deleted; otherwise 409 says exactly where it is still used.
async function deleteCourse(req, res) {
  const course = await findCourse(req.params.id);
  const reason = deleteRefusal(course, await readCourseUsage(course._id));
  if (reason) throw httpError(409, reason);

  await Course.deleteOne({ _id: course._id });
  res.json({ success: true, data: { id: course._id, courseCode: course.courseCode, courseName: course.courseName }, error: null });
}

// Splits one CSV line into trimmed field values. No quote handling (team decision) — a comma
// inside a value, e.g. a course name, will incorrectly split that value into two fields.
// Splits CSV text into rows of values the way Excel and Google Sheets write it (RFC 4180): a value that
// contains a comma, a quote or a line break is wrapped in "...", and a quote inside it is written twice ("").
// So "Signals, Systems and Control" is one value. Spaces around a value are trimmed (inside quotes they are
// kept). Empty lines are skipped. A quoted value that is never closed is a 400.
function splitCsvRecords(text) {
  const records = [];
  let record = [];
  let field = "";
  let quoted = false; // inside "..."
  let wasQuoted = false; // the current value was written in quotes
  const endField = () => {
    record.push(wasQuoted ? field : field.trim());
    field = "";
    wasQuoted = false;
  };
  const endRecord = () => {
    endField();
    if (!(record.length === 1 && record[0] === "")) records.push(record);
    record = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"'; // "" inside quotes is one quote
        i += 1;
      } else quoted = false;
      continue;
    }
    if (ch === '"' && !wasQuoted && field.trim() === "") {
      quoted = true;
      wasQuoted = true;
      field = "";
    } else if (ch === ",") endField();
    else if (ch === "\n") endRecord();
    else if (!(wasQuoted && /\s/.test(ch))) field += ch; // spaces after a closing quote are ignored
  }
  if (quoted) throw httpError(400, 'The CSV has a quoted value that is never closed: check the file for a missing ".');
  endRecord();
  return records;
}

// Turns raw CSV text into an array of plain row objects keyed by column name, e.g.
// { courseCode: "CSEN 301", courseName: "...", ... }. Columns can be in any order; blank
// lines are skipped. Throws one 400 if a required column is missing from the header, or if
// any data row doesn't have the same number of fields as the header (a likely sign of an
// unescaped comma, since there is no quote handling).
function parseCsv(text) {
  let csv = text.replace(/\r/g, ""); // normalize Windows line endings (\r\n) to \n
  csv = csv.replace(/^﻿/, ""); // strip a leading BOM, e.g. from a file saved by Excel

  const records = splitCsvRecords(csv);
  if (records.length === 0) throw httpError(400, "csv is empty.");

  const [header, ...dataLines] = records;

  const missingColumns = CSV_COLUMNS.filter((name) => !header.includes(name));
  if (missingColumns.length > 0) {
    throw httpError(400, `CSV is missing required column(s): ${missingColumns.join(", ")}.`);
  }
  if (dataLines.length === 0) throw httpError(400, "CSV has a header row but no data rows.");

  const rows = [];
  const problems = [];
  dataLines.forEach((fields, index) => {
    if (fields.length !== header.length) {
      problems.push(`Row ${index + 1}: expected ${header.length} columns, found ${fields.length}.`);
      return;
    }
    rows.push(Object.fromEntries(header.map((name, i) => [name, fields[i] ?? ""])));
  });
  if (problems.length > 0) throw httpError(400, problems.join(" "));

  return rows;
}

// "CS;DMET" -> ["CS", "DMET"]. "" -> []. Used for the three semicolon-list columns.
function splitList(value) {
  return value === "" ? [] : value.split(";").map((v) => v.trim()).filter(Boolean);
}

// Turns one parsed CSV row into the exact shape readCourseInput (req 18) expects, then runs
// the same validation req 18/20 already use — one rule, shared by every way of creating a
// course. Returns { rowNum, input } on success; row numbers count data rows only (1 = the
// first course row, header excluded), since parseCsv already dropped blank lines.
// Collects every row's problems instead of stopping at the first bad row, so the admin fixes
// everything the file has wrong in one pass, same principle as readCourseInput itself.
function validateCsvRows(rows) {
  const problems = [];
  const inputs = [];
  const seenCodeAtRow = new Map(); // lowercase course code -> the first row number that used it

  rows.forEach((row, index) => {
    const rowNum = index + 1;
    let input;
    try {
      input = readCourseInput({
        courseCode: row.courseCode,
        courseName: row.courseName,
        creditHours: row.creditHours,
        courseType: row.courseType,
        facultyMajor: splitList(row.facultyMajor),
        recommendedSemester: row.recommendedSemester,
        offeringSeason: splitList(row.offeringSeason),
        prerequisites: splitList(row.prerequisites),
      });
    } catch (err) {
      problems.push(`Row ${rowNum}: ${err.message}`);
      return;
    }

    const key = input.courseCode.toLowerCase();
    if (seenCodeAtRow.has(key)) {
      problems.push(`Row ${rowNum}: duplicate course code ${input.courseCode} (first seen on row ${seenCodeAtRow.get(key)}).`);
    } else {
      seenCodeAtRow.set(key, rowNum);
      inputs.push({ rowNum, input });
    }
  });

  if (problems.length > 0) throw httpError(400, problems.join(" "));
  return inputs;
}

// The prerequisite graph the batch would produce once imported: every existing course's
// prerequisites, overlaid with every CSV row's prerequisites (a row being imported always
// wins over whatever that course currently has in the database). Keyed by course code
// (uppercase) rather than _id, so a new course not created yet can still be a graph node.
async function buildPrerequisiteGraph(inputs) {
  const existing = await Course.find().select("courseCode prerequisites").populate("prerequisites", "courseCode").lean();

  const graph = new Map();
  for (const c of existing) {
    graph.set(c.courseCode.toUpperCase(), (c.prerequisites || []).filter(Boolean).map((p) => p.courseCode.toUpperCase()));
  }
  for (const { input } of inputs) {
    graph.set(input.courseCode.toUpperCase(), input.prerequisiteCodes.map((code) => code.toUpperCase()));
  }
  return graph;
}

// Every prerequisite code must be a node in the graph above: either already in the catalogue,
// or another row in this same file (a valid forward reference). resolvePrerequisites alone
// can't tell the difference, since it only checks the database.
function checkPrerequisitesExist(inputs, graph) {
  const problems = [];
  for (const { rowNum, input } of inputs) {
    for (const code of input.prerequisiteCodes) {
      if (!graph.has(code.toUpperCase())) {
        problems.push(`Row ${rowNum}: prerequisite "${code}" is not in the course catalogue and not in this file.`);
      }
    }
  }
  if (problems.length > 0) throw httpError(400, problems.join(" "));
}

// Depth-first search over the whole graph for any cycle at all (not just one involving a
// single target course, unlike findPrerequisiteLoop above) — importing several new,
// cross-referencing courses at once could introduce a cycle that no single row's own
// prerequisites would reveal on its own. Returns the cycle as a list of course codes, or null.
function findAnyCycle(graph) {
  const IN_PROGRESS = 1;
  const DONE = 2;
  const state = new Map();
  const path = [];

  function visit(code) {
    if (state.get(code) === DONE) return null;
    if (state.get(code) === IN_PROGRESS) return [...path.slice(path.indexOf(code)), code];

    state.set(code, IN_PROGRESS);
    path.push(code);
    for (const prereq of graph.get(code) || []) {
      const cycle = visit(prereq);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(code, DONE);
    return null;
  }

  for (const code of graph.keys()) {
    const cycle = visit(code);
    if (cycle) return cycle;
  }
  return null;
}

// POST /api/courses/import — req 128 — Validate + bulk upsert courses from a CSV; reject the whole file if any row is invalid.
// Body: { csv: "<raw CSV text>" }. Existing course codes are updated (same rules as req 20);
// new ones are created. The whole import happens in one transaction, so a failure partway
// through never leaves the catalogue half-updated.
async function importCoursesCsv(req, res) {
  const { csv } = req.body || {};
  if (typeof csv !== "string" || csv.trim() === "") {
    throw httpError(400, "csv (the file's text content) is required.");
  }

  const rows = parseCsv(csv);
  const inputs = validateCsvRows(rows);

  const graph = await buildPrerequisiteGraph(inputs);
  checkPrerequisitesExist(inputs, graph);
  const cycle = findAnyCycle(graph);
  if (cycle) throw httpError(400, `This file would make the prerequisites go in a circle: ${cycle.join(" → ")}.`);

  const codes = inputs.map(({ input }) => input.courseCode);
  const existingByCode = new Map(
    (await Course.find({ courseCode: { $in: codes } }).collation(IGNORE_CASE).select("_id courseCode").lean()).map((c) => [
      c.courseCode.toLowerCase(),
      c,
    ])
  );

  let created = 0;
  let updated = 0;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const idByCode = new Map();
      for (const [code, doc] of existingByCode) idByCode.set(code, doc._id);

      // Pass 1: create/update every course with its plain fields, prerequisites left as-is
      // for now — a prerequisite might be another row in this same batch that doesn't have
      // an id yet.
      for (const { input } of inputs) {
        const key = input.courseCode.toLowerCase();
        const existing = existingByCode.get(key);
        const fields = {
          courseCode: input.courseCode,
          courseName: input.courseName,
          creditHours: input.creditHours,
          courseType: input.courseType,
          facultyMajor: input.facultyMajor,
          recommendedSemester: input.recommendedSemester,
          offeringSeason: input.offeringSeason,
        };
        if (existing) {
          await Course.updateOne({ _id: existing._id }, { $set: fields }, { session, runValidators: true });
          updated += 1;
        } else {
          const [doc] = await Course.create([{ ...fields, prerequisites: [] }], { session });
          idByCode.set(key, doc._id);
          created += 1;
        }
      }

      // A prerequisite can point at a course that's neither in this batch nor just created —
      // an existing catalogue course this import doesn't otherwise touch (e.g. CSEN 301 in
      // this file lists CSEN 102, which isn't itself being imported). checkPrerequisitesExist
      // already confirmed every such code exists somewhere; idByCode just doesn't have its id
      // yet, so look up whatever's still missing before Pass 2 needs it.
      const referencedCodes = new Set();
      for (const { input } of inputs) {
        for (const code of input.prerequisiteCodes) referencedCodes.add(code.toLowerCase());
      }
      const unresolvedCodes = [...referencedCodes].filter((code) => !idByCode.has(code));
      if (unresolvedCodes.length > 0) {
        const found = await Course.find({ courseCode: { $in: unresolvedCodes } })
          .collation(IGNORE_CASE)
          .select("_id courseCode")
          .session(session)
          .lean();
        for (const c of found) idByCode.set(c.courseCode.toLowerCase(), c._id);
      }

      // Pass 2: every course this batch touches has an id now, and so does every course it
      // references as a prerequisite, so prerequisites can be resolved and set.
      for (const { rowNum, input } of inputs) {
        const key = input.courseCode.toLowerCase();
        const prerequisites = input.prerequisiteCodes.map((code) => {
          const id = idByCode.get(code.toLowerCase());
          if (!id) throw httpError(500, `Could not resolve prerequisite "${code}" for row ${rowNum}.`);
          return id;
        });
        await Course.updateOne({ _id: idByCode.get(key) }, { $set: { prerequisites } }, { session });
      }
    });
  } finally {
    await session.endSession();
  }

  const courses = await Course.find({ courseCode: { $in: codes } })
    .collation(IGNORE_CASE)
    .select(CATALOGUE_FIELDS)
    .populate("prerequisites", PREREQUISITE_FIELDS)
    .sort({ recommendedSemester: 1, courseCode: 1 })
    .lean();

  res.status(200).json({ success: true, data: { created, updated, courses }, error: null });
}

module.exports = {
  createCourse,
  listCourses,
  getCourse,
  updateCourse,
  deleteCourse,
  getCourseUsage,
  importCoursesCsv,
};
