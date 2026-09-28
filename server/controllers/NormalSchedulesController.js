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

// GET /api/normalSchedules/:studentId — req 31,32,33 — Weekly schedule, registered courses, credit hours.
async function getSchedule(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/normalSchedules/:studentId/swap-eligible-groups — req 34 — Groups whose course-code set exactly matches this student's.
async function getSwapEligibleGroups(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/normalSchedules/:studentId/download — req 49 — PDF export of the processed schedule.
async function downloadSchedule(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getSchedule,
  getSwapEligibleGroups,
  downloadSchedule,
};
