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

// GET /api/activityHistory — req 123,124,125 — Global history — filter by action/date, search by student or staff.
async function listAllHistory(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/activityHistory/export — req 126 — Export the currently filtered view.
async function exportHistory(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/activityHistory/:studentId — req 123 — One student's history.
async function listHistoryForStudent(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  listAllHistory,
  exportHistory,
  listHistoryForStudent,
};
