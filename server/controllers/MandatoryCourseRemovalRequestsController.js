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
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const AcademicTerm = require("../models/AcademicTerm");
const User = require("../models/User");
const Course = require("../models/Course");
const Review = require("../services/RequestReviewService");

const STATUSES = ["Pending", "Approved", "Rejected"];
const DECISIONS = ["Approved", "Rejected"];
const COURSE_FIELDS = "courseCode courseName creditHours offeringSeason";

function populateRequest(query) {
  return query
    .populate({ path: "student", model: User, select: `${Review.PERSON_FIELDS} advisingReason assignedAdvisor` })
    .populate({ path: "course", model: Course, select: COURSE_FIELDS })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" });
}

// One request as the Coordinator's list and details page show it.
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
// Query (all optional, combined with AND):
//   search        student ID, course code, or the requesting Advisor's name or GUC email (req 66)
//   advisor       the requesting Advisor's user id (req 67)
//   status        Pending | Approved | Rejected (req 67)
//   submittedFrom, submittedTo   YYYY-MM-DD, inclusive, Cairo calendar days (req 67)
// Newest first. data: { requests, total, filtered }.
async function listRequests(req, res) {
  const search = Review.readText(req.query, "search");
  const advisor = Review.readObjectId(req.query, "advisor");
  const status = Review.readChoice(req.query, "status", STATUSES);
  const submitted = Review.submittedRange(req.query);

  const filter = {};
  if (advisor) filter.requestedBy = new mongoose.Types.ObjectId(advisor);
  if (status) filter.status = status;
  if (submitted) filter.createdAt = submitted;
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

// The student's schedules that are not processed yet and still hold the course: what an approval changes.
async function unprocessedSchedulesWith(studentId, courseId) {
  const schedules = await AdvisingStudentSchedule.find({
    student: studentId,
    status: { $ne: "Processed" },
    "courses.course": courseId,
  })
    .select("academicTerm status")
    .populate({ path: "academicTerm", model: AcademicTerm, select: "year season" })
    .lean();
  return schedules.map((schedule) => ({
    id: schedule._id,
    status: schedule.status,
    academicTerm: schedule.academicTerm ? `${schedule.academicTerm.season} ${schedule.academicTerm.year}` : null,
  }));
}

// GET /api/mandatoryCourseRemovalRequests/:id — req 68 — Open one request from the search/filter results.
// Adds the student's advising details and, while Pending, the unprocessed schedules an approval would change.
async function getRequest(req, res) {
  Review.requireObjectId(req.params.id, "request id");
  const request = await populateRequest(MandatoryCourseRemovalRequest.findById(req.params.id)).lean();
  if (!request) throw Review.httpError(404, "Mandatory-course removal request not found");
  if (!request.student || !request.course) {
    throw Review.httpError(409, "This request points at a student or course that no longer exists");
  }

  const assignedAdvisor = request.student.assignedAdvisor
    ? await User.findById(request.student.assignedAdvisor).select("fullName gucEmail").lean()
    : null;
  const affectedSchedules =
    request.status === "Pending" ? await unprocessedSchedulesWith(request.student._id, request.course._id) : [];

  res.json({
    success: true,
    data: {
      ...requestRow(request),
      studentAdvising: {
        advisingReason: request.student.advisingReason || null,
        assignedAdvisor: Review.person(assignedAdvisor),
      },
      affectedSchedules,
    },
    error: null,
  });
}

// POST /api/mandatoryCourseRemovalRequests/:id/decide — req 69 — Approve removes the course from the mandatory list + any unprocessed draft.
// Body: { decision: "Approved" | "Rejected", responseNote }.
// Approved: the request's Approved status is what takes the course off the student's mandatory
// list (GET /api/transcripts/:studentId/mandatory-candidates reads it), and the course is pulled
// from every schedule of the student that is not Processed. Rejected: nothing else changes, so the
// course stays mandatory. Both happen in one transaction; a request can be decided only once.
async function decideRequest(req, res) {
  const { decision, responseNote } = Review.readDecision(req.body, DECISIONS);

  let removedFrom = 0;
  let decided;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      removedFrom = 0;
      decided = await Review.decideOnce(
        MandatoryCourseRemovalRequest,
        req.params.id,
        "Pending",
        { $set: { status: decision, responseNote, respondedBy: req.user._id, respondedAt: new Date() } },
        "Mandatory-course removal request",
        { session }
      );
      if (decision === "Approved") {
        const result = await AdvisingStudentSchedule.updateMany(
          { student: decided.student, status: { $ne: "Processed" }, "courses.course": decided.course },
          { $pull: { courses: { course: decided.course } } },
          { session }
        );
        removedFrom = result.modifiedCount;
      }
    });
  } finally {
    await session.endSession();
  }

  const request = await populateRequest(MandatoryCourseRemovalRequest.findById(decided._id)).lean();
  res.json({
    success: true,
    data: { ...requestRow(request), removedFromSchedules: removedFrom },
    error: null,
  });
}

module.exports = {
  createRequest,
  listRequests,
  getRequest,
  decideRequest,
};
