/**
 * controllers/SwapRequestsController.js
 *
 * Request handlers for the `swapRequests` resource: Normal Student
 * whole-schedule swaps (req 35-39). Each handler is wired to its method,
 * path and role guard in routes/SwapRequestsRoutes.js, mounted at
 * /api/swapRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/swapRequests — req 35 — Snapshot current group + course set; store desired group numbers.
async function createSwapRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/swapRequests/mine — req 38 — My submitted/completed requests.
async function getMyRequests(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/swapRequests/open — req 36 — Open requests I'm eligible to complete (identity hidden).
async function getOpenEligibleRequests(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/swapRequests/:id/complete — req 37 — Revalidate everything, then atomically exchange both students' groups/slots.
async function completeSwap(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/swapRequests/:id — req 39 — Withdraw my own open request.
async function withdrawSwapRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createSwapRequest,
  getMyRequests,
  getOpenEligibleRequests,
  completeSwap,
  withdrawSwapRequest,
};
