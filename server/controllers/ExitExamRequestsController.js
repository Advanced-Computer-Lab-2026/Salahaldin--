/**
 * controllers/ExitExamRequestsController.js
 *
 * Request handlers for the `exitExamRequests` resource: Exit-exam requests
 * for a single unplaceable failed course (req 108-109, 115). Each handler is
 * wired to its method, path and role guard in
 * routes/ExitExamRequestsRoutes.js, mounted at /api/exitExamRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/exitExamRequests — req 108 — Advisor requests, with justification.
async function createRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/exitExamRequests/:id/decide — req 109 — Coordinator approve/reject.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/exitExamRequests/mine — req 115 — Student's own request status + response.
async function getMyRequestStatus(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createRequest,
  decideRequest,
  getMyRequestStatus,
};
