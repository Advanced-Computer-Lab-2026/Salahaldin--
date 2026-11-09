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

const ExitExamRequest = require("../models/ExitExamRequest");
const Review = require("../services/RequestReviewService");
const ExitExamService = require("../services/ExitExamService");
const NotificationService = require("../services/NotificationService");

const JUSTIFICATION_MIN = 20;
const JUSTIFICATION_MAX = 1000;

function requestRow(request) {
  return {
    id: request._id,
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
// that course) and has no Pending or Approved exit-exam request. The justification explains why the course cannot be
// placed in the next Winter, Spring or Summer term. The Coordinators are notified (req 120).
async function createRequest(req, res) {
  const { studentId, courseId, justification } = req.body || {};
  ExitExamService.requireObjectId(studentId, "student id");
  ExitExamService.requireObjectId(courseId, "course id");
  const text = typeof justification === "string" ? justification.trim() : "";
  if (text.length < JUSTIFICATION_MIN) {
    throw Review.httpError(
      400,
      `Explain in at least ${JUSTIFICATION_MIN} characters why the course cannot be placed in the next Winter, Spring or Summer term`
    );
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

// POST /api/exitExamRequests/:id/decide — req 109 — Coordinator approve/reject.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/exitExamRequests/mine — req 115 — Student's own request status + response.
async function getMyRequestStatus(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getEligibility,
  createRequest,
  decideRequest,
  getMyRequestStatus,
};
