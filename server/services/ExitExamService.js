/**
 * services/ExitExamService.js
 *
 * Who can get an exit-exam request (req 108). The rule, from the
 * Requirements sheet: an Advisor may request an exit exam for an advising
 * student who has EXACTLY ONE remaining failed course that cannot be
 * repeated before graduation. The request names that course and explains
 * why it cannot be placed in the next Winter, Spring or Summer term.
 *
 * "Remaining failed course" is the student's mandatory list (req 61): a
 * course attempted and never passed (failed or unattended), minus courses a
 * Coordinator approved for removal (req 69). A later pass clears it.
 *
 * Placement check: the next Winter, Spring and Summer terms are the first
 * term of each season that has not started yet (the same terms a graduation
 * plan uses, req 103). For each one the service says whether the course is
 * offered in that season (Course.offeringSeason; no season = any term). A
 * course offered in none of them cannot be repeated before graduation. A
 * course that is offered in one of them can still be requested, because a
 * valid placement may be impossible there (e.g. no room in the credit-hour
 * allowance); the Advisor's explanation must then say why.
 *
 * Only the student's assigned Advisor may send the request, the same rule as
 * a mandatory-course removal (req 64). A student has at most one live
 * request: a Pending or Approved request blocks a new one; after a rejection
 * the Advisor may ask again.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
const Course = require("../models/Course");
const AcademicTerm = require("../models/AcademicTerm");
const ExitExamRequest = require("../models/ExitExamRequest");
const AdvisingScheduleService = require("./AdvisingScheduleService");

const LIVE_STATUSES = ["Pending", "Approved"];
const STUDENT_FIELDS = "fullName gucEmail studentId role major currentSemester isActive assignedAdvisor";

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function requireObjectId(value, label) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) {
    throw httpError(400, `A valid ${label} is required`);
  }
}

async function findAdvisingStudent(studentId) {
  requireObjectId(studentId, "student id");
  const student = await User.findById(studentId)
    .select(STUDENT_FIELDS)
    .populate({ path: "assignedAdvisor", model: User, select: "fullName gucEmail" })
    .lean();
  if (!student || student.role !== "AdvisingStudent") throw httpError(404, "Advising student not found");
  return student;
}

// Every exit-exam request for the student, newest first.
function requestsFor(studentId) {
  return ExitExamRequest.find({ student: studentId })
    .populate({ path: "course", model: Course, select: "courseCode courseName creditHours offeringSeason" })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
}

const SEASONS = ["Winter", "Spring", "Summer"];

// The first not-yet-started term of each season, in date order. A season with no such term is left out.
async function nextTerms(now = new Date()) {
  const upcoming = await AcademicTerm.find({ termStart: { $gt: now } })
    .select("year season termStart")
    .sort({ termStart: 1, _id: 1 })
    .lean();
  const first = new Map();
  upcoming.forEach((term) => {
    if (!first.has(term.season)) first.set(term.season, term);
  });
  return [...first.values()];
}

// Whether `course` can go in each of the next Winter, Spring and Summer terms, by the seasons it is offered in.
// { terms: [{ id, season, year, offered }], missingSeasons, offeredInNextTerms }.
async function placementFor(course) {
  const seasons = Array.isArray(course?.offeringSeason) ? course.offeringSeason : [];
  const terms = (await nextTerms()).map((term) => ({
    id: term._id,
    season: term.season,
    year: term.year,
    offered: seasons.length === 0 || seasons.includes(term.season),
  }));
  const present = new Set(terms.map((term) => term.season));
  return {
    terms,
    missingSeasons: SEASONS.filter((season) => !present.has(season)),
    offeredInNextTerms: terms.some((term) => term.offered),
  };
}

// { student, failedCourses, requests, liveRequest, isAssigned, eligible, reason, placement }.
// `placement` is the placement check for the one failed course (null unless there is exactly one).
// `reason` says why the viewer cannot send a request now, or is null when they can.
async function checkEligibility(studentId, advisorId) {
  const student = await findAdvisingStudent(studentId);
  const [failedCourses, requests] = await Promise.all([
    AdvisingScheduleService.mandatoryCandidates(student._id),
    requestsFor(student._id),
  ]);
  const liveRequest = requests.find((request) => LIVE_STATUSES.includes(request.status)) || null;
  const isAssigned = String(student.assignedAdvisor?._id || "") === String(advisorId);

  let reason = null;
  if (!student.isActive) reason = "This student's account is deactivated.";
  else if (!isAssigned) {
    reason = student.assignedAdvisor
      ? `Only the student's assigned advisor, ${student.assignedAdvisor.fullName}, can request an exit exam.`
      : "This student has no assigned advisor yet, so nobody can request an exit exam.";
  } else if (liveRequest) {
    const code = liveRequest.course?.courseCode || "a course";
    reason =
      liveRequest.status === "Pending"
        ? `An exit-exam request for ${code} is already waiting for the Coordinator.`
        : `An exit exam for ${code} was already approved.`;
  } else if (failedCourses.length === 0) reason = "This student has no remaining failed course.";
  else if (failedCourses.length > 1) {
    reason = `This student has ${failedCourses.length} remaining failed courses. An exit exam needs exactly one.`;
  }

  const placement = failedCourses.length === 1 ? await placementFor(failedCourses[0].course) : null;
  return { student, failedCourses, requests, liveRequest, isAssigned, eligible: reason === null, reason, placement };
}

// Two requests sent at the same moment can both pass checkEligibility. After inserting, the
// earliest live request for the student wins; a later one is deleted and refused.
async function keepOnlyFirstLive(created) {
  const first = await ExitExamRequest.findOne({ student: created.student, status: { $in: LIVE_STATUSES } })
    .sort({ createdAt: 1, _id: 1 })
    .select("_id")
    .lean();
  if (String(first?._id) === String(created._id)) return;
  await ExitExamRequest.deleteOne({ _id: created._id });
  throw httpError(409, "An exit-exam request for this student was just sent. Reload to see it.");
}

module.exports = { LIVE_STATUSES, nextTerms, placementFor, requireObjectId, findAdvisingStudent, requestsFor, checkEligibility, keepOnlyFirstLive };
