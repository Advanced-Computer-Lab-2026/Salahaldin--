/**
 * controllers/NormalSchedulesController.js
 *
 * Request handlers for the `normalSchedules` resource: Normal Student
 * schedule viewing + whole-schedule swap eligibility (req 31-34, 49). Each
 * handler is wired to its method, path and role guard in
 * routes/NormalSchedulesRoutes.js, mounted at /api/normalSchedules.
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

// GET /api/normalSchedules/:studentId — req 31,32,33 — Weekly schedule, registered courses, credit hours.
// Optional query: ?academicTermId=<id> (defaults to the current term, WorkflowStatusService.getCurrentTerm).
async function getSchedule(req, res) {
  const data = await ScheduleViewService.getWeeklySchedule({
    viewer: req.user,
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
    kind: "normal",
  });
  res.status(200).json({ success: true, data, error: null });
}

// GET /api/normalSchedules/:studentId/swap-eligible-groups — req 34 — Groups whose course-code set exactly matches this student's.
async function getSwapEligibleGroups(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/normalSchedules/:studentId/download — req 49 — PDF export of the processed schedule.
async function downloadSchedule(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId) || typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
    throw Object.assign(new Error("Valid studentId and explicit academicTermId are required"), { statusCode: 400 });
  }
  if (req.user.role !== "NormalStudent" || String(req.user._id) !== studentId.toLowerCase()) {
    throw Object.assign(new Error("Only your own normal schedule may be downloaded"), { statusCode: 403 });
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
  getSwapEligibleGroups,
  downloadSchedule,
};
