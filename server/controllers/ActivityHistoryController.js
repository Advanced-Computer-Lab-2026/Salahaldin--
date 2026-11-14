/**
 * controllers/ActivityHistoryController.js
 *
 * Request handlers for the `activityHistory` resource: Automatic schedule
 * processing/reopening audit log (req 123-126). Each handler is wired to its
 * method, path and role guard in routes/ActivityHistoryRoutes.js, mounted at
 * /api/activityHistory.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const ScheduleActivityHistory = require("../models/ScheduleActivityHistory");
const User = require("../models/User");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// Only these fields of a user ever leave the server in a history entry. Passwords are stored in plaintext in this
// project, so the populate must never be left to return the whole user document.
const STUDENT_FIELDS = "fullName studentId";
const STAFF_FIELDS = "fullName gucEmail role";

// The entries of `filter`, newest first, shaped as the history page expects (req 123):
// [{ _id, student: { _id, fullName, studentId }, action, scheduleVersion, performedBy: { _id, fullName, gucEmail, role },
//    reopeningReason, date }]. `reopeningReason` is only there on a reopening. A staff member who has since been removed
// from the advising system is still a user, so their name stays on their entries; if the user no longer exists at all,
// `performedBy` is null.
async function readEntries(filter) {
  return ScheduleActivityHistory.find(filter)
    .select("student action scheduleVersion performedBy reopeningReason date")
    .populate({ path: "student", model: User, select: STUDENT_FIELDS })
    .populate({ path: "performedBy", model: User, select: STAFF_FIELDS })
    .sort({ date: -1, _id: -1 })
    .lean();
}

// GET /api/activityHistory — req 123,124,125 — Global history — filter by action/date, search by student or staff.
// req 123: every recorded entry, for all advising students, newest first. The filters and the search (req 124, 125)
// are separate requirements and are not applied here yet.
async function listAllHistory(req, res) {
  const entries = await readEntries({});
  res.json({ success: true, data: entries, error: null });
}

// GET /api/activityHistory/export — req 126 — Export the currently filtered view.
async function exportHistory(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/activityHistory/:studentId — req 123 — One student's history.
// One advising student's entries, newest first; an empty list when nothing was recorded yet. 400 for a malformed id,
// 404 when the id is not an advising student (only advising students have an advising schedule to process or reopen).
async function listHistoryForStudent(req, res) {
  const { studentId } = req.params;
  if (!mongoose.isObjectIdOrHexString(studentId)) fail(400, "A valid student id is required");
  const student = await User.findById(studentId).select("role").lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  const entries = await readEntries({ student: student._id });
  res.json({ success: true, data: entries, error: null });
}

module.exports = {
  listAllHistory,
  exportHistory,
  listHistoryForStudent,
};
