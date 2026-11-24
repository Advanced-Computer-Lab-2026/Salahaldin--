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
const { cairoMidnight, matchingUserIds } = require("../services/RequestReviewService");
const PdfService = require("../services/PdfService");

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

// A `from` / `to` bound as a Date. A plain date (2026-09-27) means that whole CAIRO day, the same as the other date
// filters in the repo (RequestReviewService.submittedRange): the start of it for `from`, the last millisecond of it for
// `to`, so both ends are inclusive. A full time (2026-09-27T10:00:00Z, or with an offset like +02:00) is exact, for a
// client that wants its own bounds. A time without Z or an offset is refused: the server's own time zone would
// silently decide what it means.
function readBound(text, name, isEnd) {
  const day = DATE_ONLY.exec(text);
  if (day) {
    const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
      fail(400, `${name} is not a real date`);
    }
    return isEnd ? new Date(cairoMidnight(y, m, d + 1).getTime() - 1) : cairoMidnight(y, m, d);
  }
  const exact = ISO_DATE_TIME.test(text) ? new Date(text) : null;
  if (!exact || Number.isNaN(exact.getTime())) fail(400, `${name} must be a date like 2026-09-27 or a time like 2026-09-27T10:00:00Z`);
  return exact;
}

const STAFF_ROLES = ["Advisor", "Coordinator", "Administrator"];
const MAX_SEARCH_LENGTH = 100;

// The MongoDB filter for the history's query parameters: ?action=Processed|Reopened&from=...&to=...&search=...
// Every part is optional and they combine (all must match). Unknown parameters are ignored, and the export (req 126) can
// reuse this for "the displayed history". 400 for anything malformed. It is async because the search looks users up.
//   req 124: action, from, to.
//   req 125: search = text that appears in the STUDENT ID of the entry's student, or in the full name or GUC email of the
//   staff member who did it, ignoring case, like the other searches in the repo. Staff are matched among Advisors,
//   Coordinators and Administrators only, so "guc.edu.eg" does not match every student's email. A removed advisor is
//   still a user, so her old entries are still found. Nobody matching gives an empty list, not an error.
async function buildHistoryFilter(query) {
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

  const search = singleValue(query, "search");
  if (search !== undefined) {
    if (search.length > MAX_SEARCH_LENGTH) fail(400, `search must be at most ${MAX_SEARCH_LENGTH} characters`);
    const [students, staff] = await Promise.all([
      matchingUserIds(search, ["AdvisingStudent"], ["studentId"]),
      matchingUserIds(search, STAFF_ROLES, ["fullName", "gucEmail"]),
    ]);
    filter.$or = [{ student: { $in: students } }, { performedBy: { $in: staff } }];
  }
  return filter;
}

// GET /api/activityHistory — req 123,124,125 — Global history — filter by action/date, search by student or staff.
// req 123: every recorded entry, for all advising students, newest first.
// req 124: ?action=Processed|Reopened&from=<date>&to=<date> narrows it, and req 125: &search=<text> keeps the entries
// whose student ID, or whose staff member's name or GUC email, contains the text (see buildHistoryFilter). A filter or a
// search that matches nothing is an empty list, not an error.
async function listAllHistory(req, res) {
  const entries = await readEntries(await buildHistoryFilter(req.query));
  res.json({ success: true, data: entries, error: null });
}

// The advising student with this id, for the per-student list and the export: 400 for a malformed id, 404 when it is not
// an advising student (only advising students have an advising schedule to process or reopen).
async function findAdvisingStudent(studentId) {
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)) fail(400, "A valid student id is required");
  const student = await User.findById(studentId).select("role fullName studentId assignedAdvisor").lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  return student;
}

// GET /api/activityHistory/export — req 126 — Export the currently filtered view.
// The displayed history as a PDF download: the same action / from / to / search as the list (req 124, 125), the same
// entries in the same order, newest first. `?studentId=<id>` exports one advising student's history, as shown on their
// page; without it, the global history. Bad parameters answer 400 as JSON, a student who is not an advising student 404.
// An empty result is still a PDF (its table says "Nothing recorded"). Times are written in Cairo time.
async function exportHistory(req, res) {
  const filter = await buildHistoryFilter(req.query);
  const studentId = singleValue(req.query, "studentId");
  const student = studentId === undefined ? null : await findAdvisingStudent(studentId);
  if (student) filter.student = student._id;
  const entries = await readEntries(filter);

  const pdf = await PdfService.buildActivityHistoryPdf({
    student,
    filters: { action: singleValue(req.query, "action"), from: singleValue(req.query, "from"), to: singleValue(req.query, "to"), search: singleValue(req.query, "search") },
    entries,
  });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date()); // 2026-11-14
  res.type("application/pdf");
  res.attachment(`schedule-activity-history${student ? `-${student.studentId}` : ""}-${today}.pdf`);
  res.send(pdf);
}

// GET /api/activityHistory/:studentId — req 123 — One student's history.
// One advising student's entries, newest first; an empty list when nothing was recorded yet. 400 for a malformed id,
// 404 when the id is not an advising student (only advising students have an advising schedule to process or reopen).
// req 124, 125: the same action / from / to / search as the global list apply to this student's entries (on this page the
// search is mostly for finding what one staff member did).
// Coordinators and Administrators read any student's; an Advisor only their own assigned students' (e.g. to show who
// processed a schedule), 403 otherwise. The global list and the export stay Coordinator/Administrator only.
async function listHistoryForStudent(req, res) {
  const { studentId } = req.params;
  if (!mongoose.isObjectIdOrHexString(studentId)) fail(400, "A valid student id is required");
  const filter = await buildHistoryFilter(req.query);
  const student = await findAdvisingStudent(studentId);
  if (req.user.role === "Advisor" && String(student.assignedAdvisor) !== String(req.user._id)) {
    fail(403, "An Advisor may only read the history of their own advising students");
  }
  const entries = await readEntries({ ...filter, student: student._id });
  res.json({ success: true, data: entries, error: null });
}

module.exports = {
  listAllHistory,
  exportHistory,
  listHistoryForStudent,
};
