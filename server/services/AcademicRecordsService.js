/** Read-only academic record queries for yearly transcripts (req 55-56). */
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

async function readYear(student, academicYear) {
  const results = await readResults(student._id, academicYear);
  if (!results.length) throw error(404, "No transcript records for the requested academic year");
  const years = await TranscriptEntry.distinct("academicYear", { student: student._id });
  return {
    student, academicYear,
    attendedYears: years.filter(Number.isInteger).sort((a, b) => a - b),
    results,
  };
}

module.exports = { readResults, readYear, COURSE_FIELDS };
