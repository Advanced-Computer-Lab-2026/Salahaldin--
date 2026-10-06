/**
 * controllers/AdvisingSchedulesController.js
 *
 * Request handlers for the `advisingSchedules` resource: Advising Student
 * draft-building workflow (req 40, 54*, 57-82, 49). *req54 lives under
 * transcripts. Each handler is wired to its method, path and role guard in
 * routes/AdvisingSchedulesRoutes.js, mounted at /api/advisingSchedules.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const ScheduleReadService = require("../services/ScheduleReadService");
const ScheduleViewService = require("../services/ScheduleViewService");
const PdfService = require("../services/PdfService");

// GET /api/advisingSchedules/:studentId — req 31,54 — Current draft/ready/processed schedule.
// Optional query: ?academicTermId=<id> (defaults to the current term, WorkflowStatusService.getCurrentTerm).
async function getSchedule(req, res) {
  const data = await ScheduleViewService.getWeeklySchedule({
    viewer: req.user,
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
    kind: "advising",
  });
  res.status(200).json({ success: true, data, error: null });
}

// POST /api/advisingSchedules/:studentId — req 62 — Open a new draft, showing any submitted SchedulingPreference.
async function createDraft(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/advisingSchedules/:studentId/courses — req 63,71,72 — Add/remove mandatory or non-mandatory courses.
async function editDraftCourses(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/advisingSchedules/:studentId/slots — req 75,76,77,78 — Assign/change/remove a lecture/tutorial/lab slot; atomic capacity update.
async function assignOrChangeSlots(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/advisingSchedules/:studentId/save-draft — req 74 — Persist an incomplete draft.
async function saveDraft(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/advisingSchedules/:studentId/validation-issues — req 79 — Computed on read — never stored (missing courses, clashes, capacity, credit-hour limits).
async function getValidationIssues(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/advisingSchedules/:studentId/ready-for-review — req 80 — Only when complete + valid.
async function markReadyForReview(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/advisingSchedules/:studentId/process — req 81 — Finalize; blocked while a slot-change request is Pending. Writes a ScheduleActivityHistory entry.
async function processSchedule(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/advisingSchedules/:studentId/reopen — req 82 — Requires a reason; bumps `version`; writes a ScheduleActivityHistory entry.
async function reopenSchedule(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/advisingSchedules/:studentId/download — req 49 — PDF export of the processed schedule.
async function downloadSchedule(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId) || typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
    throw Object.assign(new Error("Valid studentId and explicit academicTermId are required"), { statusCode: 400 });
  }
  if (req.user.role !== "AdvisingStudent" || String(req.user._id) !== studentId.toLowerCase()) {
    throw Object.assign(new Error("Only your own advising schedule may be downloaded"), { statusCode: 403 });
  }
  const { term, schedule } = await ScheduleReadService.readForTerm(req.user._id, academicTermId, req.user.role);
  const data = ScheduleReadService.exportData({ _id: req.user._id, fullName: req.user.fullName, studentId: req.user.studentId, role: req.user.role }, term, schedule);
  const pdf = await PdfService.buildSchedulePdf(data);
  res.type("application/pdf");
  res.attachment(`schedule-${req.user._id}-${term._id}.pdf`);
  res.send(pdf);
}

module.exports = {
  getSchedule,
  createDraft,
  editDraftCourses,
  assignOrChangeSlots,
  saveDraft,
  getValidationIssues,
  markReadyForReview,
  processSchedule,
  reopenSchedule,
  downloadSchedule,
};
