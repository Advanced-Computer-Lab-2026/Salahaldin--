/**
 * controllers/TranscriptsController.js
 *
 * Request handlers for the `transcripts` resource: Academic history /
 * transcript (req 54-56). Each handler is wired to its method, path and role
 * guard in routes/TranscriptsRoutes.js, mounted at /api/transcripts.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicRecordsService = require("../services/AcademicRecordsService");
const PdfService = require("../services/PdfService");
const AcademicHistoryService = require("../services/AcademicHistoryService");
const Course = require("../models/Course");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// :studentId is the User document _id, not the university student ID string.
async function authorizedStudent(req, staffOnly = false) {
  const id = req.params.studentId;
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) fail(400, "Invalid student identifier");
  const staff = ["Advisor", "Coordinator"].includes(req.user.role);
  if (!staff && (staffOnly || req.user.role !== "AdvisingStudent" || String(req.user._id) !== id.toLowerCase())) {
    fail(403, "Not authorized to access this student's records");
  }
  const student = await User.findById(id).select("fullName gucEmail studentId role major gpa completedHours currentSemester assignedAdvisor")
    .populate({ path: "assignedAdvisor", select: "fullName gucEmail" }).lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  return student;
}

function requestedYear(req) {
  const year = req.params.year;
  if (typeof year !== "string" || !/^\d+$/.test(year) || !Number.isSafeInteger(Number(year))) fail(400, "Invalid academic year");
  return Number(year);
}

// GET /api/transcripts/:studentId — req 54 — All attempts, current processed courses,
// and major catalogue courses excluding completed/in-progress courses, computed on read.
async function getAcademicHistory(req, res) {
  const student = await authorizedStudent(req);
  const data = await AcademicHistoryService.buildHistory(student);
  res.json({ success: true, data, error: null });
}

// GET /api/transcripts/:studentId/years — req 55 follow-up — The academic years this student
// has transcript records for, without needing to guess one first (or fall back to req 54).
async function getAttendedYears(req, res) {
  const student = await authorizedStudent(req);
  const years = await AcademicRecordsService.attendedYears(student._id);
  res.json({ success: true, data: { studentId: student._id, attendedYears: years }, error: null });
}

// GET /api/transcripts/:studentId/:year — req 55 — One attended academic year's results.
async function getTranscriptForYear(req, res) {
  const student = await authorizedStudent(req);
  const data = await AcademicRecordsService.readYear(student, requestedYear(req));
  res.json({ success: true, data, error: null });
}

// GET /api/transcripts/:studentId/:year/download — req 56 — PDF export.
async function downloadTranscript(req, res) {
  const student = await authorizedStudent(req);
  const data = await AcademicRecordsService.readYear(student, requestedYear(req));
  const pdf = await PdfService.buildTranscriptPdf(data);
  res.type("application/pdf");
  res.attachment(`transcript-${student._id}-${data.academicYear}.pdf`);
  res.send(pdf);
}

// GET /api/transcripts/:studentId/mandatory-candidates — req 61.
async function getMandatoryCourseCandidates(req, res) {
  const student = await authorizedStudent(req, true);
  const attempts = await AcademicRecordsService.readResults(student._id);
  const { failedCourses } = AcademicRecordsService.classifyResults(attempts);
  // TODO: awaiting tasks 64/69 — removal owners persist requests and Approved decisions.
  // Confirmed rule: an approved student/course removal applies across all terms.
  // This endpoint never approves a request, modifies a schedule, or expires a removal.
  const approvedRemovals = await MandatoryCourseRemovalRequest.find({ student: student._id, status: "Approved" })
    .select("course status respondedAt responseNote respondedBy")
    .populate({ path: "course", model: Course, select: AcademicRecordsService.COURSE_FIELDS })
    .populate({ path: "respondedBy", model: User, select: "fullName" })
    .sort({ respondedAt: 1, _id: 1 }).lean();
  if (approvedRemovals.some((removal) => !removal.course?._id)) {
    fail(409, "An approved mandatory-course removal references a missing course");
  }
  const removedIds = new Set(approvedRemovals.map((removal) => String(removal.course._id)));
  const candidates = failedCourses.filter((candidate) => !removedIds.has(String(candidate.course._id)));
  // req 64: removal requests still waiting for a coordinator, so the page can mark those courses "Removal pending".
  const pendingRemovals = await MandatoryCourseRemovalRequest.find({ student: student._id, status: "Pending" })
    .select("course reason createdAt").sort({ createdAt: 1, _id: 1 }).lean();
  // req 69: the latest rejected request of each course that is still mandatory and has nothing newer waiting, so the
  // schedule builder can show the Advisor the result (an approved one is in approvedRemovals).
  const waiting = new Set(pendingRemovals.map((request) => String(request.course)));
  const rejected = await MandatoryCourseRemovalRequest.find({ student: student._id, status: "Rejected" })
    .select("course status respondedAt responseNote respondedBy")
    .populate({ path: "course", model: Course, select: AcademicRecordsService.COURSE_FIELDS })
    .populate({ path: "respondedBy", model: User, select: "fullName" })
    .sort({ respondedAt: -1, _id: -1 }).lean();
  const seen = new Set();
  const rejectedRemovals = rejected.filter((request) => {
    const id = String(request.course?._id || "");
    if (!id || seen.has(id) || waiting.has(id) || removedIds.has(id)) return false;
    seen.add(id);
    return true;
  });
  // TODO: awaiting task 63 — course-selection owner consumes this candidate list.
  res.json({ success: true, data: { studentId: student._id, candidates, approvedRemovals, pendingRemovals, rejectedRemovals }, error: null });
}

module.exports = {
  getMandatoryCourseCandidates,
  getAcademicHistory,
  getAttendedYears,
  getTranscriptForYear,
  downloadTranscript,
};
