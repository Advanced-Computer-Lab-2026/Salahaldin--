/**
 * services/BachelorProjectService.js
 *
 * Bachelor-project eligibility (req 59), computed on read from the transcript and the major's catalogue.
 *
 * Rule from the Requirements sheet: the student must have completed every course of semesters 1-6 and every
 * English course including RPW. A student with only one or two failed courses from semesters 1-6 is still
 * eligible, as long as every English course is complete.
 *
 * Decisions taken where the sheet is silent (change them here if the team disagrees):
 *   - English courses are AS 102, SM 101, RPW 401 and CPS 402 (the curriculum's English list). German is not English.
 *   - "Courses of semesters 1-6" are the major's non-elective catalogue courses whose semester is 1-6, using the
 *     same semester override as the seed (DMET 502 is a semester-7 course for CS students).
 *   - A course is complete once any attempt passed. A course attempted but never passed counts as failed;
 *     an unattended attempt (grade FA) is a failed attempt too. A course never attempted is not complete and is
 *     never covered by the one-or-two-failed exception.
 */

const AcademicRecordsService = require("./AcademicRecordsService");

const ENGLISH_CODES = ["AS 102", "SM 101", "RPW 401", "CPS 402"];
const LAST_SEMESTER = 6;
const MAX_FAILED = 2;
const SEMESTER_OVERRIDES = { "DMET 502": { CS: 7 } };

const semesterFor = (course, major) => SEMESTER_OVERRIDES[course.courseCode]?.[major] ?? course.recommendedSemester;
const isEnglish = (course) => ENGLISH_CODES.includes(String(course.courseCode).toUpperCase());

function courseRow(course, status, major) {
  return {
    id: course._id,
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: course.creditHours ?? null,
    semester: semesterFor(course, major) ?? null,
    status,
  };
}

/**
 * Pure check, so it can be tested without a database.
 *   major: "CS" | "DMET"
 *   catalogue: the major's courses (courseCode, courseName, creditHours, courseType, recommendedSemester)
 *   results: every transcript attempt, as AcademicRecordsService.readResults returns them
 * Returns { eligible, summary, englishCourses, unfinishedCourses, failedCount, notTakenCount, englishMissingCount }.
 */
function checkEligibility({ major, catalogue, results }) {
  const { byCourse, passedCourseIds } = AcademicRecordsService.classifyResults(results);
  const statusOf = (course) => {
    const id = String(course._id);
    if (passedCourseIds.has(id)) return "Passed";
    const attempts = byCourse.get(id)?.attempts || [];
    if (attempts.length === 0) return "Not taken";
    return attempts.every((attempt) => attempt.grade === "FA") ? "Unattended" : "Failed";
  };

  const englishCourses = catalogue
    .filter(isEnglish)
    .sort((a, b) => ENGLISH_CODES.indexOf(a.courseCode) - ENGLISH_CODES.indexOf(b.courseCode))
    .map((course) => courseRow(course, statusOf(course), major));

  const unfinishedCourses = catalogue
    .filter((course) => !isEnglish(course) && course.courseType !== "Elective")
    .filter((course) => {
      const semester = semesterFor(course, major);
      return Number.isInteger(semester) && semester >= 1 && semester <= LAST_SEMESTER;
    })
    .map((course) => courseRow(course, statusOf(course), major))
    .filter((row) => row.status !== "Passed")
    .sort((a, b) => a.semester - b.semester || a.courseCode.localeCompare(b.courseCode));

  const englishMissing = englishCourses.filter((row) => row.status !== "Passed");
  const failedCount = unfinishedCourses.filter((row) => row.status === "Failed" || row.status === "Unattended").length;
  const notTakenCount = unfinishedCourses.filter((row) => row.status === "Not taken").length;
  const englishComplete = englishMissing.length === 0 && englishCourses.length === ENGLISH_CODES.length;
  const eligible = englishComplete && notTakenCount === 0 && failedCount <= MAX_FAILED;

  const reasons = [];
  if (englishCourses.length < ENGLISH_CODES.length) reasons.push("an English course is missing from the course catalogue");
  if (englishMissing.length > 0) reasons.push(`${englishMissing.map((row) => row.courseCode).join(", ")} not passed yet`);
  if (notTakenCount > 0) reasons.push(`${notTakenCount} course${notTakenCount === 1 ? "" : "s"} of semesters 1-6 not taken yet`);
  if (failedCount > MAX_FAILED) reasons.push(`${failedCount} failed courses of semesters 1-6 (at most ${MAX_FAILED} are allowed)`);

  let summary;
  if (!eligible) summary = `Not eligible: ${reasons.join("; ")}.`;
  else if (failedCount === 0) summary = "Eligible: every course of semesters 1-6 and every English course is complete.";
  else summary = `Eligible: every English course is complete and only ${failedCount} course${failedCount === 1 ? " is" : "s are"} failed from semesters 1-6.`;

  return {
    eligible,
    summary,
    englishCourses,
    unfinishedCourses,
    failedCount,
    notTakenCount,
    englishMissingCount: englishMissing.length,
  };
}

// req 60: eligibility for one advising student, loading their major's catalogue and transcript.
// Returns null when the student has no CS or DMET major (eligibility can't be judged).
async function eligibilityFor(student) {
  if (!["CS", "DMET"].includes(student?.major)) return null;
  const Course = require("../models/Course");
  const [catalogue, results] = await Promise.all([
    Course.find({ facultyMajor: student.major }).select("courseCode courseName creditHours courseType recommendedSemester").lean(),
    AcademicRecordsService.readResults(student._id),
  ]);
  return checkEligibility({ major: student.major, catalogue, results });
}

// req 60: with the bachelor project a student takes at most four courses, at most two core and at most two
// humanities. Humanities are the catalogue's "Huma" courses (German, Seminar, Introduction to Management and
// Project Management). Team decision: every other course (Core or Elective) counts as a core course.
const PROJECT_SEASONS = ["Winter", "Spring"];
const MAX_WITH_PROJECT = 4;
const MAX_CORE_WITH_PROJECT = 2;
const MAX_HUMA_WITH_PROJECT = 2;
const isHumanities = (course) => course?.courseType === "Huma";

// What breaks the four-course rule for this list of courses ({ courseCode, courseType }), as sentences; [] when it holds.
function projectCourseProblems(courses) {
  const list = courses || [];
  const huma = list.filter(isHumanities);
  const core = list.filter((course) => !isHumanities(course));
  const codes = (items) => items.map((course) => course.courseCode).join(", ");
  const problems = [];
  if (list.length > MAX_WITH_PROJECT) {
    problems.push(`With the bachelor project at most ${MAX_WITH_PROJECT} courses are allowed; the draft has ${list.length}.`);
  }
  if (core.length > MAX_CORE_WITH_PROJECT) {
    problems.push(`With the bachelor project at most ${MAX_CORE_WITH_PROJECT} core courses are allowed; the draft has ${core.length} (${codes(core)}).`);
  }
  if (huma.length > MAX_HUMA_WITH_PROJECT) {
    problems.push(`With the bachelor project at most ${MAX_HUMA_WITH_PROJECT} humanities are allowed; the draft has ${huma.length} (${codes(huma)}).`);
  }
  return problems;
}

module.exports = {
  ENGLISH_CODES,
  MAX_FAILED,
  PROJECT_SEASONS,
  MAX_WITH_PROJECT,
  MAX_CORE_WITH_PROJECT,
  MAX_HUMA_WITH_PROJECT,
  semesterFor,
  isEnglish,
  isHumanities,
  checkEligibility,
  eligibilityFor,
  projectCourseProblems,
};
