/**
 * controllers/MandatoryCourseRemovalRequestsController.js
 *
 * Request handlers for the `mandatoryCourseRemovalRequests` resource:
 * Advisor-requested, Coordinator-approved mandatory-course removals (req
 * 63-69). Each handler is wired to its method, path and role guard in
 * routes/MandatoryCourseRemovalRequestsRoutes.js, mounted at
 * /api/mandatoryCourseRemovalRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const User = require("../models/User");
const Course = require("../models/Course");
const Review = require("../services/RequestReviewService");
const AcademicRecordsService = require("../services/AcademicRecordsService");

const REASON_MAX = 500;
const DEFERRAL_HOURS = 157;
// The valid cases from the Requirements sheet (req 64), plus "other" because the sheet says "include".
// The case is optional for older clients; when given, the objective part of it is checked here.
const CASES = ["makeup", "hours", "pairs", "other"];

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function eligibleForMakeup(courseResults, failedCourses) {
  const attempts = courseResults.attempts;
  const firstMakeup = attempts.find((attempt) => attempt.season === "First Makeup");
  const hasSecondMakeup = attempts.some((attempt) => attempt.season === "Second Makeup");

  // Every student is eligible for a first makeup. A second one is available
  // only after a failed first makeup, only once, and only with 1-2 failed
  // courses overall (unattended-only courses are not failed courses).
  if (hasSecondMakeup) return false;
  if (!firstMakeup) return true;
  if (firstMakeup.passed) return false;

  const failedCourseCount = failedCourses.filter(({ attempts: courseAttempts }) =>
    courseAttempts.some((attempt) => attempt.grade !== "FA")
  ).length;
  return failedCourseCount >= 1 && failedCourseCount <= 2;
}

function idFrom(body, name) {
  const value = body?.[name];
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) fail(400, `A valid ${name} id is required`);
  return value;
}

const COURSE_FIELDS = "courseCode courseName creditHours offeringSeason";

function populateRequest(query) {
  return query
    .populate({ path: "student", model: User, select: Review.PERSON_FIELDS })
    .populate({ path: "course", model: Course, select: COURSE_FIELDS })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" });
}

// One request as the Coordinator's list shows it.
function requestRow(request) {
  return {
    id: request._id,
    student: Review.person(request.student),
    course: Review.courseSummary(request.course),
    advisor: Review.person(request.requestedBy),
    reason: request.reason || "",
    status: request.status,
    submittedAt: request.createdAt,
    responseNote: request.responseNote || null,
    respondedBy: Review.person(request.respondedBy),
    respondedAt: request.respondedAt || null,
  };
}

// POST /api/mandatoryCourseRemovalRequests — req 64 — Advisor requests removal + reason.
// Body: { student, course, reason, case? }. Only the student's assigned advisor may ask, only for a course that is
// mandatory for the student right now (failed or unattended, never passed, not already removed), and only once while
// a request for the same course is still pending. The course stays mandatory until a Coordinator approves (req 69).
async function createRequest(req, res) {
  const studentId = idFrom(req.body, "student");
  const courseId = idFrom(req.body, "course");
  const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
  if (!reason) fail(400, "A reason is required");
  if (reason.length > REASON_MAX) fail(400, `The reason must be at most ${REASON_MAX} characters`);
  const removalCase = req.body.case;
  if (removalCase !== undefined && !CASES.includes(removalCase)) fail(400, `Invalid case. Allowed values: ${CASES.join(", ")}`);

  const student = await User.findById(studentId).select("fullName role assignedAdvisor completedHours").lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  if (String(student.assignedAdvisor || "") !== String(req.user._id)) {
    fail(403, "Only the student's assigned advisor can request a mandatory-course removal");
  }

  const course = await Course.findById(courseId).select("courseCode courseName creditHours").lean();
  if (!course) fail(404, "Course not found");

  // Mandatory right now = failed or unattended and never passed (req 61), minus approved removals.
  const results = await AcademicRecordsService.readResults(student._id);
  const { failedCourses } = AcademicRecordsService.classifyResults(results);
  const mandatoryCourse = failedCourses.find((item) => String(item.course._id) === courseId);
  if (!mandatoryCourse) {
    fail(400, `${course.courseCode} is not a mandatory course for this student: it was never failed or unattended, or it is already passed`);
  }
  if (removalCase === "makeup" && !eligibleForMakeup(mandatoryCourse, failedCourses)) {
    fail(400, `${course.courseCode} is not eligible for another makeup based on this student's recorded results and failed-course count`);
  }
  const existing = await MandatoryCourseRemovalRequest.find({ student: student._id, course: course._id, status: { $in: ["Pending", "Approved"] } })
    .select("status").lean();
  if (existing.some((r) => r.status === "Approved")) fail(409, `${course.courseCode} was already removed from this student's mandatory list`);
  if (existing.some((r) => r.status === "Pending")) fail(409, `A removal request for ${course.courseCode} is already waiting for a coordinator`);

  if (removalCase === "hours" && !(Number(student.completedHours) > DEFERRAL_HOURS)) {
    fail(400, `Deferral for completed hours needs more than ${DEFERRAL_HOURS} completed credit hours; this student has ${student.completedHours ?? 0}`);
  }

  const created = await MandatoryCourseRemovalRequest.create({
    student: student._id,
    course: course._id,
    requestedBy: req.user._id,
    reason,
    status: "Pending",
  });

  res.status(201).json({
    success: true,
    data: {
      _id: created._id,
      student: student._id,
      course,
      requestedBy: req.user._id,
      reason: created.reason,
      status: created.status,
      createdAt: created.createdAt,
    },
    error: null,
  });
}

// GET /api/mandatoryCourseRemovalRequests — req 65,66,67,68 — Coordinator list/search/filter.
// req 65: every removal request, newest first. data: { requests, total, filtered }.
// Query (optional):
//   search   student ID, course code, or the requesting Advisor's name or GUC email (req 66)
async function listRequests(req, res) {
  const search = Review.readText(req.query, "search");

  const filter = {};
  if (search) {
    const [studentIds, advisorIds, courseIds] = await Promise.all([
      Review.matchingUserIds(search, ["AdvisingStudent"], ["studentId"]),
      Review.matchingUserIds(search, ["Advisor"], ["fullName", "gucEmail"]),
      Review.matchingCourseIds(search),
    ]);
    filter.$or = [
      { student: { $in: studentIds } },
      { requestedBy: { $in: advisorIds } },
      { course: { $in: courseIds } },
    ];
  }

  const [requests, total] = await Promise.all([
    populateRequest(MandatoryCourseRemovalRequest.find(filter)).sort({ createdAt: -1, _id: -1 }).lean(),
    MandatoryCourseRemovalRequest.countDocuments({}),
  ]);
  const rows = requests.map(requestRow);
  res.json({ success: true, data: { requests: rows, total, filtered: rows.length }, error: null });
}

// POST /api/mandatoryCourseRemovalRequests/:id/decide — req 69 — Approve removes the course from the mandatory list + any unprocessed draft.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createRequest,
  listRequests,
  decideRequest,
};
