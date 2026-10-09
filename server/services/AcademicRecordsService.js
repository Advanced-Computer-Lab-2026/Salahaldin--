/** Read-only transcript queries and course classification (req 54-56, 61). */
const TranscriptEntry = require("../models/TranscriptEntry");
const Course = require("../models/Course");

const COURSE_FIELDS = "courseCode courseName creditHours prerequisites offeringSeason facultyMajor";
const SEASONS = ["Winter", "Spring", "Summer", "First Makeup", "Second Makeup"];

function error(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

async function readResults(studentId, academicYear) {
  const filter = { student: studentId };
  if (academicYear !== undefined) filter.academicYear = academicYear;
  const entries = await TranscriptEntry.find(filter)
    .select("course academicYear season grade passed")
    .populate({ path: "course", model: Course, select: COURSE_FIELDS })
    .sort({ academicYear: 1, createdAt: 1, _id: 1 }).lean();
  if (entries.some((entry) => !entry.course)) throw error(409, "A transcript entry references a missing course");
  // Preserve every recorded attempt. Do not choose a winning grade after repeats.
  return entries.map((entry) => ({
    id: entry._id, course: entry.course, academicYear: entry.academicYear,
    season: entry.season, grade: entry.grade, passed: entry.passed,
  })).sort((a, b) => a.academicYear - b.academicYear || SEASONS.indexOf(a.season) - SEASONS.indexOf(b.season));
}

// req 55 follow-up: exposed on its own so a caller can learn a student's attended years
// without first requesting one specific year (readYear 404s if that year has no records).
async function attendedYears(studentId) {
  const years = await TranscriptEntry.distinct("academicYear", { student: studentId });
  return years.filter(Number.isInteger).sort((a, b) => a - b);
}

async function readYear(student, academicYear) {
  const results = await readResults(student._id, academicYear);
  if (!results.length) throw error(404, "No transcript records for the requested academic year");
  return {
    student, academicYear,
    attendedYears: await attendedYears(student._id),
    results,
  };
}

// Req 54/61: retain every attempt; any recorded pass completes the course.
// No latest-grade replacement, GPA recalculation, or transcript mutation.
function classifyResults(results) {
  const byCourse = new Map();
  for (const result of results) {
    if (!result.course?._id || typeof result.passed !== "boolean"
      || typeof result.grade !== "string" || !result.grade.trim()
      || !Number.isInteger(result.academicYear) || !SEASONS.includes(result.season)) {
      throw error(409, "Academic records have missing or invalid course, result, grade, year, or season data");
    }
    if (result.grade === "FA" && result.passed) throw error(409, "An unattended attempt cannot be marked as passed");
    const id = String(result.course._id);
    if (!byCourse.has(id)) byCourse.set(id, { course: result.course, attempts: [] });
    byCourse.get(id).attempts.push(result);
  }
  const passedCourseIds = new Set();
  const failedCourses = [];
  for (const [id, group] of byCourse) {
    if (group.attempts.some((attempt) => attempt.passed)) {
      passedCourseIds.add(id);
    } else {
      const reasons = [];
      if (group.attempts.some((attempt) => attempt.grade !== "FA")) reasons.push("Failed");
      if (group.attempts.some((attempt) => attempt.grade === "FA")) reasons.push("Unattended");
      failedCourses.push({ ...group, reasons });
    }
  }
  return { byCourse, passedCourseIds, failedCourses };
}

module.exports = { readResults, readYear, attendedYears, COURSE_FIELDS, classifyResults };
