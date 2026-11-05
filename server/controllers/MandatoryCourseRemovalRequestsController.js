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

const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const User = require("../models/User");
const Course = require("../models/Course");
const Review = require("../services/RequestReviewService");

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
async function createRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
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
