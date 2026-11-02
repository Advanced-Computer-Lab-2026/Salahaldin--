/**
 * services/ExitExamService.js
 *
 * Who can get an exit-exam request (req 108). The rule, from the
 * Requirements sheet: an Advisor may request an exit exam for an advising
 * student who has EXACTLY ONE remaining failed course that cannot be
 * repeated before graduation. "Remaining failed course" is a course the
 * student attempted and never passed (failed or unattended), read from the
 * transcript with AcademicRecordsService, so a later pass clears it. The
 * request must name that course and explain why it cannot be placed in the
 * next Winter, Spring or Summer term.
 *
 * A student can have only one live request at a time: a Pending or Approved
 * request blocks a new one. After a rejection the Advisor may ask again.
 */

const User = require("../models/User");
const ExitExamRequest = require("../models/ExitExamRequest");
const AcademicRecordsService = require("./AcademicRecordsService");

const LIVE_STATUSES = ["Pending", "Approved"];

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

async function findAdvisingStudent(studentId) {
  const student = await User.findById(studentId)
    .select("fullName gucEmail studentId role major currentSemester isActive assignedAdvisor")
    .lean();
  if (!student || student.role !== "AdvisingStudent") throw httpError(404, "Advising student not found");
  return student;
}

// { student, failedCourses, liveRequest, eligible, reason } — reason says why not, when not eligible.
async function checkEligibility(studentId) {
  const student = await findAdvisingStudent(studentId);
  const results = await AcademicRecordsService.readResults(student._id);
  const { failedCourses } = AcademicRecordsService.classifyResults(results);
  const liveRequest = await ExitExamRequest.findOne({ student: student._id, status: { $in: LIVE_STATUSES } })
    .select("course status createdAt")
    .populate({ path: "course", select: "courseCode courseName" })
    .lean();

  let reason = null;
  if (!student.isActive) reason = "This student's account is deactivated.";
  else if (liveRequest) {
    const code = liveRequest.course?.courseCode || "a course";
    reason =
      liveRequest.status === "Pending"
        ? `An exit-exam request for ${code} is already waiting for the Coordinator.`
        : `An exit exam for ${code} was already approved.`;
  } else if (failedCourses.length === 0) reason = "This student has no remaining failed course.";
  else if (failedCourses.length > 1) {
    reason = `This student has ${failedCourses.length} remaining failed courses. An exit exam needs exactly one.`;
  }

  return { student, failedCourses, liveRequest, eligible: reason === null, reason };
}

module.exports = { LIVE_STATUSES, checkEligibility, findAdvisingStudent };
