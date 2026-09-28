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

// POST /api/mandatoryCourseRemovalRequests — req 64 — Advisor requests removal + reason.
async function createRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/mandatoryCourseRemovalRequests — req 65,66,67,68 — Coordinator list/search/filter.
async function listRequests(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/mandatoryCourseRemovalRequests/:id/decide — req 69 — Approve removes the course from the mandatory list + any unprocessed draft.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createRequest,
  listRequests,
  decideRequest,
};
