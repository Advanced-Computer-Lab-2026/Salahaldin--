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
const NotificationService = require("../services/NotificationService");

const STATUSES = ["Pending", "Approved", "Rejected"];
const DECISIONS = ["Approved", "Rejected"];
const JUSTIFICATION_MAX = 1000;

function requestRow(request) {
  return {
    id: request._id,
    ...(request.student?.fullName ? { student: Review.person(request.student) } : {}),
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

// The request with its student, course, Advisor and Coordinator filled in (req 109, 115).
function populateRequest(query) {
  return query
    .populate({ path: "student", model: User, select: `${Review.PERSON_FIELDS} assignedAdvisor isActive` })
    .populate({ path: "course", model: Course, select: "courseCode courseName creditHours offeringSeason" })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" });
}

// GET /api/exitExamRequests/eligibility/:studentId — req 108 — Can this Advisor request an exit exam for the student?
// Returns the student's remaining failed courses, every exit-exam request already sent for them, whether a new
// request is possible right now (with the reason when it is not), and, when there is exactly one failed course, the
// placement check: is it offered in the next Winter, Spring or Summer term? So the form never offers an impossible
// request and the Advisor sees what the explanation has to answer.
async function getEligibility(req, res) {
  const result = await ExitExamService.checkEligibility(req.params.studentId, req.user._id);
  res.json({
    success: true,
    data: {
      student: {
        ...Review.person(result.student),
        isActive: result.student.isActive !== false,
        assignedAdvisor: Review.person(result.student.assignedAdvisor),
      },
      isAssignedAdvisor: result.isAssigned,
      eligible: result.eligible,
      reason: result.reason,
      failedCourses: result.failedCourses.map((group) => ({
        ...Review.courseSummary(group.course),
        reasons: group.reasons,
        attempts: group.attempts.map((attempt) => ({
          academicYear: attempt.academicYear,
          season: attempt.season,
          grade: attempt.grade,
        })),
      })),
      requests: result.requests.map(requestRow),
      placement: result.placement,
    },
    error: null,
  });
}

// POST /api/exitExamRequests — req 108 — Advisor requests, with justification.
// Body: { studentId, courseId, justification }. studentId is the student's User _id. Allowed only for the
// student's assigned Advisor, when the student is active, has exactly one remaining failed course (courseId must be
// that course) and has no Pending or Approved exit-exam request. The justification is required (at most 1000 characters,
// like every other required note) and explains why the course cannot be
// placed in the next Winter, Spring or Summer term. The Coordinators are notified (req 120).
async function createRequest(req, res) {
  const { studentId, courseId, justification } = req.body || {};
  ExitExamService.requireObjectId(studentId, "student id");
  ExitExamService.requireObjectId(courseId, "course id");
  const text = typeof justification === "string" ? justification.trim() : "";
  if (!text) {
    throw Review.httpError(400, "Explain why the course cannot be placed in the next Winter, Spring or Summer term");
  }
  if (text.length > JUSTIFICATION_MAX) {
    throw Review.httpError(400, `The explanation must be at most ${JUSTIFICATION_MAX} characters`);
  }

  const check = await ExitExamService.checkEligibility(studentId, req.user._id);
  if (!check.isAssigned) throw Review.httpError(403, check.reason);
  if (!check.eligible) throw Review.httpError(409, check.reason);
  const only = check.failedCourses[0].course;
  if (String(only._id) !== String(courseId)) {
    throw Review.httpError(400, `The exit exam must be for the student's one remaining failed course, ${only.courseCode}`);
  }

  const created = await ExitExamRequest.create({
    student: check.student._id,
    requestedBy: req.user._id,
    course: only._id,
    justification: text,
    status: "Pending",
  });
  await ExitExamService.keepOnlyFirstLive(created);
  await NotificationService.notifyExitExamActionRequired(check.student.fullName, only.courseCode); // req 120

  const [request] = (await ExitExamService.requestsFor(check.student._id)).filter(
    (item) => String(item._id) === String(created._id)
  );
  res.status(201).json({ success: true, data: requestRow(request), error: null });
}

// GET /api/exitExamRequests — req 109 — The Coordinator's list of exit-exam requests, so a Pending one can be
// opened and decided. Every request, newest first. Query (all optional, combined with AND):
//   search         student ID or name, course code ("CSEN 501" or "csen501"), or the Advisor's name or GUC email
//   status         Pending | Approved | Rejected
//   advisor        the requesting Advisor's user id
//   submittedFrom, submittedTo   YYYY-MM-DD, Cairo calendar days, both inclusive
// Answers { requests, total, filtered }: total counts every request, filtered the ones that match.
async function listRequests(req, res) {
  const search = Review.readText(req.query, "search");
  const status = Review.readChoice(req.query, "status", STATUSES);
  const advisor = Review.readObjectId(req.query, "advisor");
  const submitted = Review.submittedRange(req.query);

  const conditions = [{}];
  if (status) conditions.push({ status });
  if (advisor) conditions.push({ requestedBy: new mongoose.Types.ObjectId(advisor) });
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
    ExitExamRequest.countDocuments({}),
  ]);
  const rows = requests.map(requestRow);
  res.json({ success: true, data: { requests: rows, total, filtered: rows.length }, error: null });
}

// GET /api/exitExamRequests/:id — req 109 — One request with what the Coordinator needs to decide it: the student,
// the course and where it is offered, the Advisor's explanation, and the placement check of the next Winter, Spring
// and Summer terms (is the course offered in any of them?). 400 bad id, 404 not found.
async function getRequest(req, res) {
  Review.requireObjectId(req.params.id, "request id");
  const request = await populateRequest(ExitExamRequest.findById(req.params.id)).lean();
  if (!request) throw Review.httpError(404, "Exit-exam request not found");
  if (!request.student || !request.course) {
    throw Review.httpError(409, "This request points at a student or course that no longer exists");
  }
  const placement = await ExitExamService.placementFor(request.course);
  res.json({
    success: true,
    data: {
      ...requestRow(request),
      student: { ...Review.person(request.student), isActive: request.student.isActive !== false },
      placement,
    },
    error: null,
  });
}

// POST /api/exitExamRequests/:id/decide — req 109 — Coordinator approve/reject.
// Body: { decision: "Approved" | "Rejected", responseNote }. The note is required. Only a Pending request can be
// decided, and only once: the update is atomic, so a second Coordinator gets 409 with the status that stands.
//   Approved: the course may be represented by an exit exam in the student's graduation plan. The plan rules
//             (GraduationPlanService.loadContext) read the Approved request, so the Advisor can now leave that one
//             course out of the terms and submit (req 107).
//   Rejected: nothing in the plan may use an exit exam; the Advisor must place the course in a valid term before
//             submitting (checkPlan refuses a plan whose exit exam has no Approved request). The Advisor may send a
//             new request later (only a Pending or Approved request blocks one, req 108).
// The student (req 117) and the Advisor who sent the request are notified.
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
  if (request.student?._id) {
    await NotificationService.notifyExitExamDecision(request.student._id, request.course?.courseCode || "your course", decision === "Approved"); // req 117
  }
  // The Advisor who sent the request is told too, so they know whether the graduation plan can use the exit exam.
  if (request.requestedBy?._id) {
    await NotificationService.notifyExitExamRequestDecided(
      request.requestedBy._id,
      request.student?.fullName || "your student",
      request.course?.courseCode || "the course",
      decision === "Approved",
      responseNote
    );
  }
  res.json({ success: true, data: requestRow(request), error: null });
}

// GET /api/exitExamRequests/mine — req 115 — Student's own request status + response.
// Every exit-exam request submitted for the signed-in advising student, newest first: the course, the Advisor who
// sent it and their explanation, the status, and the Coordinator's response note, name and date once decided.
// The filter comes from the session, never from the request, so a student only ever sees their own requests.
async function getMyRequestStatus(req, res) {
  const requests = await ExitExamService.requestsFor(req.user._id);
  res.json({ success: true, data: { requests: requests.map(requestRow) }, error: null });
}

module.exports = {
  getEligibility,
  createRequest,
  listRequests,
  getRequest,
  decideRequest,
  getMyRequestStatus,
};
