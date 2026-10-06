/** Assemble read-only history for req 54 using the current term and major catalogue. */
const Course = require("../models/Course");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const AcademicRecordsService = require("./AcademicRecordsService");
const WorkflowStatusService = require("./WorkflowStatusService");

const HISTORY_COURSE_FIELDS = `${AcademicRecordsService.COURSE_FIELDS} courseType recommendedSemester`;
function fail(message) { throw Object.assign(new Error(message), { statusCode: 409 }); }

function validateCourse(course) {
  if (!course?._id || !course.courseCode || !course.courseName || !Number.isFinite(course.creditHours)
    || !Array.isArray(course.prerequisites) || course.prerequisites.some((p) => !p?._id || !p.courseCode)
    || !Array.isArray(course.offeringSeason) || !course.offeringSeason.length
    || course.offeringSeason.some((season) => !["Winter", "Spring", "Summer"].includes(season))
    || !Number.isInteger(course.recommendedSemester)) {
    fail("Academic history references a course with missing metadata or prerequisites");
  }
}

async function buildHistory(student) {
  if (!["CS", "DMET"].includes(student.major)) fail("The student's major is not established");
  const currentTerm = await WorkflowStatusService.getCurrentTerm();
  if (!currentTerm) fail("No academic term is configured for academic history");
  const results = await AcademicRecordsService.readResults(student._id);
  const { passedCourseIds } = AcademicRecordsService.classifyResults(results);
  // TODO: awaiting tasks 62/81 — schedule owners must persist course selections
  // and the Processed status; draft/reopened courses are not current registrations.
  const schedules = await AdvisingStudentSchedule.find({ student: student._id, academicTerm: currentTerm._id })
    .populate({ path: "courses.course", model: Course, select: HISTORY_COURSE_FIELDS,
      populate: { path: "prerequisites", model: Course, select: "courseCode courseName", retainNullValues: true } })
    .limit(2).lean();
  if (schedules.length > 1) fail("Multiple schedules exist for this student and current term");
  const catalogue = await Course.find({ facultyMajor: student.major }).select(HISTORY_COURSE_FIELDS)
    .populate({ path: "prerequisites", model: Course, select: "courseCode courseName", retainNullValues: true })
    .sort({ recommendedSemester: 1, courseCode: 1 }).lean();
  for (const course of catalogue) validateCourse(course);
  const current = [];
  const currentIds = new Set();
  if (schedules[0]?.status === "Processed") {
    if (!Array.isArray(schedules[0].courses)) fail("The processed schedule has no course list");
    for (const entry of schedules[0].courses) {
      validateCourse(entry.course);
      const id = String(entry.course._id);
      if (passedCourseIds.has(id)) fail("The processed schedule contains an already completed course");
      if (currentIds.has(id)) fail("The processed schedule contains a duplicate course");
      currentIds.add(id);
      current.push(entry.course);
    }
  }
  // All major catalogue options, including electives; no inferred elective selections.
  const remaining = catalogue.filter((course) => !passedCourseIds.has(String(course._id)) && !currentIds.has(String(course._id)));
  // Frontend contract calls attempts "completed". Preserve failures truthfully;
  // the frontend owner must remove its passed-only display filter to show every attempt.
  return {
    student,
    currentTerm: { _id: currentTerm._id, year: currentTerm.year, season: currentTerm.season },
    completed: results,
    current,
    remaining,
  };
}

module.exports = { buildHistory };
