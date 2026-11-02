/**
 * controllers/ExitExamRequestsController.js
 *
 * Request handlers for the `exitExamRequests` resource: Exit-exam requests
 * for a single unplaceable failed course (req 108-109, 115). Each handler is
 * wired to its method, path and role guard in
 * routes/ExitExamRequestsRoutes.js, mounted at /api/exitExamRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const ExitExamRequest = require("../models/ExitExamRequest");
const User = require("../models/User");
const Course = require("../models/Course");
const Review = require("../services/RequestReviewService");
const ExitExamService = require("../services/ExitExamService");

const STATUSES = ["Pending", "Approved", "Rejected"];
const DECISIONS = ["Approved", "Rejected"];
const JUSTIFICATION_MIN = 20;
const JUSTIFICATION_MAX = 1000;
const COURSE_FIELDS = "courseCode courseName creditHours offeringSeason";

function populateRequest(query) {
  return query
    .populate({ path: "student", model: User, select: `${Review.PERSON_FIELDS} assignedAdvisor` })
    .populate({ path: "course", model: Course, select: COURSE_FIELDS })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" });
}

function requestRow(request) {
  return {
    id: request._id,
    student: Review.person(request.student),
    course: Review.courseSummary(request.course),
    advisor: Review.person(request.requestedBy),
    justification: request.justification || "",
    status: request.status,
    submittedAt: request.createdAt,
    responseNote: request.responseNote || null,
    respondedBy: Review.person(request.respondedBy),
    respondedAt: request.respondedAt || null,
  };
}

// An Advisor sees the requests they made and the requests for students assigned to them.
async function advisorScope(advisorId) {
  const assigned = await User.find({ role: "AdvisingStudent", assignedAdvisor: advisorId }).select("_id").lean();
  return { $or: [{ requestedBy: advisorId }, { student: { $in: assigned.map((s) => s._id) } }] };
}

// GET /api/exitExamRequests/eligibility/:studentId — req 108 — Can this student get an exit-exam request?
// Lets the Advisor's form show the one failed course (or why none can be requested) before submitting.
async function getEligibility(req, res) {
  Review.requireObjectId(req.params.studentId, "student id");
  const result = await ExitExamService.checkEligibility(req.params.studentId);
  res.json({
    success: true,
    data: {
      student: Review.person(result.student),
      eligible: result.eligible,
      reason: result.reason,
      failedCourses: result.failedCourses.map((group) => ({
        ...Review.courseSummary(group.course),
        reasons: group.reasons,
        attempts: group.attempts.map((a) => ({ academicYear: a.academicYear, season: a.season, grade: a.grade })),
      })),
      liveRequest: result.liveRequest
        ? { id: result.liveRequest._id, status: result.liveRequest.status, courseCode: result.liveRequest.course?.courseCode }
        : null,
    },
    error: null,
  });
}

// POST /api/exitExamRequests — req 108 — Advisor requests, with justification.
// Body: { studentId, courseId, justification }. studentId is the student's User _id.
async function createRequest(req, res) {
  const { studentId, courseId, justification } = req.body || {};
  Review.requireObjectId(studentId, "student id");
  Review.requireObjectId(courseId, "course id");
  if (typeof justification !== "string" || justification.trim().length < JUSTIFICATION_MIN) {
    throw Review.httpError(
      400,
      `Explain in at least ${JUSTIFICATION_MIN} characters why the course cannot be placed in the next Winter, Spring or Summer term`
    );
  }
  const text = justification.trim();
  if (text.length > JUSTIFICATION_MAX) {
    throw Review.httpError(400, `The explanation must be at most ${JUSTIFICATION_MAX} characters`);
  }

  const check = await ExitExamService.checkEligibility(studentId);
  if (!check.eligible) throw Review.httpError(409, check.reason);
  const only = check.failedCourses[0];
  if (String(only.course._id) !== String(courseId)) {
    throw Review.httpError(
      400,
      `The exit exam must be for the student's one remaining failed course, ${only.course.courseCode}`
    );
  }

  const created = await ExitExamRequest.create({
    student: check.student._id,
    requestedBy: req.user._id,
    course: only.course._id,
    justification: text,
    status: "Pending",
  });
  const request = await populateRequest(ExitExamRequest.findById(created._id)).lean();
  res.status(201).json({ success: true, data: requestRow(request), error: null });
}

// GET /api/exitExamRequests — req 108, 109 — Coordinator: every request. Advisor: requests they made or
// for their assigned students. Query (optional): search (student ID, course code, Advisor name or email),
// status, advisor (Coordinator only), submittedFrom, submittedTo (YYYY-MM-DD). Newest first.
async function listRequests(req, res) {
  const search = Review.readText(req.query, "search");
  const status = Review.readChoice(req.query, "status", STATUSES);
  const advisor = Review.readObjectId(req.query, "advisor");
  const submitted = Review.submittedRange(req.query);

  const scope = req.user.role === "Advisor" ? await advisorScope(req.user._id) : {};
  const conditions = [scope];
  if (status) conditions.push({ status });
  if (advisor && req.user.role === "Coordinator") conditions.push({ requestedBy: new mongoose.Types.ObjectId(advisor) });
  if (submitted) conditions.push({ createdAt: submitted });
  if (search) {
    const [studentIds, advisorIds, courseIds] = await Promise.all([
      Review.matchingUserIds(search, ["AdvisingStudent"], ["studentId", "fullName"]),
      Review.matchingUserIds(search, ["Advisor"], ["fullName", "gucEmail"]),
      Review.matchingCourseIds(search),
    ]);
    conditions.push({
      $or: [{ student: { $in: studentIds } }, { requestedBy: { $in: advisorIds } }, { course: { $in: courseIds } }],
    });
  }

  const [requests, total] = await Promise.all([
    populateRequest(ExitExamRequest.find({ $and: conditions })).sort({ createdAt: -1, _id: -1 }).lean(),
    ExitExamRequest.countDocuments(scope),
  ]);
  const rows = requests.map(requestRow);
  res.json({ success: true, data: { requests: rows, total, filtered: rows.length }, error: null });
}

// GET /api/exitExamRequests/mine — req 115 — Student's own request status + response.
// Every exit-exam request submitted for the logged-in advising student, newest first.
async function getMyRequestStatus(req, res) {
  const requests = await populateRequest(ExitExamRequest.find({ student: req.user._id }))
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  res.json({ success: true, data: { requests: requests.map(requestRow) }, error: null });
}

// GET /api/exitExamRequests/:id — req 109 — One request with everything the Coordinator needs to decide.
async function getRequest(req, res) {
  Review.requireObjectId(req.params.id, "request id");
  const request = await populateRequest(ExitExamRequest.findById(req.params.id)).lean();
  if (!request) throw Review.httpError(404, "Exit-exam request not found");
  if (!request.student || !request.course) {
    throw Review.httpError(409, "This request points at a student or course that no longer exists");
  }
  if (req.user.role === "Advisor") {
    const mine = String(request.requestedBy?._id) === String(req.user._id);
    const assigned = String(request.student.assignedAdvisor) === String(req.user._id);
    if (!mine && !assigned) throw Review.httpError(403, "You can only open requests you made or for your assigned students");
  }
  res.json({ success: true, data: requestRow(request), error: null });
}

// POST /api/exitExamRequests/:id/decide — req 109 — Coordinator approve/reject.
// Body: { decision: "Approved" | "Rejected", responseNote }. A request can be decided only once.
// Approved: the course may be represented by an exit exam in the student's graduation plan (the plan
// submission, req 107, reads the Approved request). Rejected: the Advisor must place the course in a
// valid term before submitting the plan.
async function decideRequest(req, res) {
  const { decision, responseNote } = Review.readDecision(req.body, DECISIONS);
  const decided = await Review.decideOnce(
    ExitExamRequest,
    req.params.id,
    "Pending",
    { $set: { status: decision, responseNote, respondedBy: req.user._id, respondedAt: new Date() } },
    "Exit-exam request"
  );
  const request = await populateRequest(ExitExamRequest.findById(decided._id)).lean();
  res.json({ success: true, data: requestRow(request), error: null });
}

module.exports = {
  getEligibility,
  createRequest,
  listRequests,
  getRequest,
  decideRequest,
  getMyRequestStatus,
};
