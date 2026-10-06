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
  const student = await User.findById(id).select("fullName studentId role major gpa completedHours currentSemester assignedAdvisor")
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

module.exports = {
  getAcademicHistory,
  getTranscriptForYear,
  downloadTranscript,
};
