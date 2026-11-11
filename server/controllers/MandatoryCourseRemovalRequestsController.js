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
const AcademicRecordsService = require("../services/AcademicRecordsService");
const WorkflowStatusService = require("../services/WorkflowStatusService");
const CapacityService = require("../services/CapacityService");
const NotificationService = require("../services/NotificationService");

const REASON_MAX = 500;
const DEFERRAL_HOURS = 157;
const RESTRICTED_PAIR_PREFIXES = ["CSEN", "MATH", "PHYS"];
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

async function hasScheduledPrerequisite(studentId, course) {
  const courseCode = String(course.courseCode || "").trim().toUpperCase();
  if (!RESTRICTED_PAIR_PREFIXES.some((prefix) => courseCode.startsWith(prefix))) {
    fail(400, "The pairs case is only available for CSEN, MATH, and PHYS courses");
  }

  const term = await WorkflowStatusService.getCurrentTerm();
  if (!term || !Array.isArray(course.prerequisites) || course.prerequisites.length === 0) return false;

  const schedules = await AdvisingStudentSchedule.find({ student: studentId, academicTerm: term._id })
    .select("courses.course")
    .limit(2)
    .lean();
  if (schedules.length > 1) {
    fail(409, "Multiple schedules exist for this student and current term; resolve them before checking restricted pairs");
  }

  const scheduledCourseIds = new Set((schedules[0]?.courses || []).map((entry) => String(entry.course)));
  return course.prerequisites.some((prerequisiteId) => scheduledCourseIds.has(String(prerequisiteId)));
}

function idFrom(body, name) {
  const value = body?.[name];
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) fail(400, `A valid ${name} id is required`);
  return value;
}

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

  const course = await Course.findById(courseId).select("courseCode courseName creditHours prerequisites").lean();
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
  if (removalCase === "pairs" && !(await hasScheduledPrerequisite(student._id, course))) {
    fail(400, `${course.courseCode} is not in a restricted pair with any course on this student's schedule.`);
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
  await NotificationService.notifyMandatoryRemovalActionRequired(student.fullName, course.courseCode); // req 120

  res.status(201).json({
    success: true,
    data: {
      _id: created._id,
      student: student._id,
      course: {
        _id: course._id,
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours,
      },
      requestedBy: req.user._id,
      reason: created.reason,
      status: created.status,
      createdAt: created.createdAt,
    },
    error: null,
  });
}

// GET /api/mandatoryCourseRemovalRequests — req 65,66,67 — Coordinator list/search/filter.
// req 65: every removal request, newest first. data: { requests, total, filtered }.
// Query (all optional, combined with AND):
//   search        student ID, course code, or the requesting Advisor's name or GUC email (req 66)
//   advisor       the requesting Advisor's user id (req 67)
//   status        Pending | Approved | Rejected (req 67)
//   submittedFrom, submittedTo   YYYY-MM-DD, inclusive, Cairo calendar days (req 67)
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
// from every schedule of the student that is not Processed, giving back the seat of each of its sessions.
// Rejected: nothing else changes, so the course stays mandatory. All of it happens in one transaction;
// a request can be decided only once. data adds removedFromSchedules and seatsReleased.
async function decideRequest(req, res) {
  const { decision, responseNote } = Review.readDecision(req.body, DECISIONS);

  let removedFrom = 0;
  let seatsReleased = 0;
  let decided;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      removedFrom = 0;
      seatsReleased = 0;
      decided = await Review.decideOnce(
        MandatoryCourseRemovalRequest,
        req.params.id,
        "Pending",
        { $set: { status: decision, responseNote, respondedBy: req.user._id, respondedAt: new Date() } },
        "Mandatory-course removal request",
        { session }
      );
      if (decision === "Approved") {
        const filter = { student: decided.student, status: { $ne: "Processed" }, "courses.course": decided.course };
        // Every session of the course held a seat in its offering: give each one back in this same
        // transaction, so pulling the course never leaves seats counted for a student who no longer has it.
        const schedules = await AdvisingStudentSchedule.find(filter).select("courses").session(session).lean();
        for (const schedule of schedules) {
          for (const entry of schedule.courses.filter((c) => String(c.course) === String(decided.course))) {
            for (const slot of entry.slots || []) {
              // false only when the seat count was already 0 (nothing to give back); the course still leaves.
              if (entry.offering && (await CapacityService.releaseSeats(entry.offering, slot.slotId, 1, { session }))) {
                seatsReleased += 1;
              }
            }
          }
        }
        const result = await AdvisingStudentSchedule.updateMany(filter, { $pull: { courses: { course: decided.course } } }, { session });
        removedFrom = result.modifiedCount;
      }
    });
  } finally {
    await session.endSession();
  }

  const request = await populateRequest(MandatoryCourseRemovalRequest.findById(decided._id)).lean();
  res.json({
    success: true,
    data: { ...requestRow(request), removedFromSchedules: removedFrom, seatsReleased },
    error: null,
  });
}

module.exports = {
  createRequest,
  listRequests,
  getRequest,
  decideRequest,
};
