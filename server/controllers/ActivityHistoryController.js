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

const ACTIONS = ScheduleActivityHistory.schema.path("action").enumValues; // ["Processed", "Reopened"]
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

// One query value as a trimmed string; undefined when the parameter is missing or empty (a form that sends its empty
// fields means "no filter"). A repeated parameter (?action=A&action=B) arrives as a list and is refused: 400.
function singleValue(query, name) {
  const value = query?.[name];
  if (value === undefined) return undefined;
  if (typeof value !== "string") fail(400, `${name} must be a single value`);
  return value.trim() === "" ? undefined : value.trim();
}

// A `from` / `to` bound as a Date. A plain date (2026-09-27) means that whole UTC day: the start of it for `from`, the last
// millisecond of it for `to`, so both ends are inclusive. A full time (2026-09-27T10:00:00Z, or with an offset like
// +02:00) is exact, for a client that wants its own local-day bounds. A time without Z or an offset is refused: the
// server's own time zone would silently decide what it means.
function readBound(text, name, isEnd) {
  const day = DATE_ONLY.exec(text);
  if (day) {
    const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
    const start = new Date(Date.UTC(y, m - 1, d));
    if (start.getUTCFullYear() !== y || start.getUTCMonth() !== m - 1 || start.getUTCDate() !== d) {
      fail(400, `${name} is not a real date`);
    }
    return isEnd ? new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1) : start;
  }
  const exact = ISO_DATE_TIME.test(text) ? new Date(text) : null;
  if (!exact || Number.isNaN(exact.getTime())) fail(400, `${name} must be a date like 2026-09-27 or a time like 2026-09-27T10:00:00Z`);
  return exact;
}

// The MongoDB filter for the history's query parameters (req 124): ?action=Processed|Reopened&from=...&to=...
// Every part is optional and they combine (all must match). Unknown parameters are ignored, so the search of req 125 can
// be added next to these, and the export (req 126) can reuse this for "the displayed history". 400 for anything malformed.
function buildHistoryFilter(query) {
  const filter = {};
  const action = singleValue(query, "action");
  if (action !== undefined) {
    if (!ACTIONS.includes(action)) fail(400, `action must be ${ACTIONS.join(" or ")}`);
    filter.action = action;
  }
  const from = singleValue(query, "from");
  const to = singleValue(query, "to");
  const start = from === undefined ? undefined : readBound(from, "from", false);
  const end = to === undefined ? undefined : readBound(to, "to", true);
  if (start && end && start > end) fail(400, "from must not be later than to");
  if (start || end) filter.date = { ...(start && { $gte: start }), ...(end && { $lte: end }) };
  return filter;
}

// GET /api/activityHistory — req 123,124,125 — Global history — filter by action/date, search by student or staff.
// req 123: every recorded entry, for all advising students, newest first.
// req 124: ?action=Processed|Reopened&from=<date>&to=<date> narrows it (see buildHistoryFilter). The search (req 125)
// is a separate requirement and is not applied here yet. A filter that matches nothing is an empty list, not an error.
async function listAllHistory(req, res) {
  const entries = await readEntries(buildHistoryFilter(req.query));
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
// req 124: the same action / from / to filters as the global list apply to this student's entries.
async function listHistoryForStudent(req, res) {
  const { studentId } = req.params;
  if (!mongoose.isObjectIdOrHexString(studentId)) fail(400, "A valid student id is required");
  const filter = buildHistoryFilter(req.query);
  const student = await User.findById(studentId).select("role").lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  const entries = await readEntries({ ...filter, student: student._id });
  res.json({ success: true, data: entries, error: null });
}

module.exports = {
  listAllHistory,
  exportHistory,
  listHistoryForStudent,
};
