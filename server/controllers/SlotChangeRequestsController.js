/**
 * controllers/SlotChangeRequestsController.js
 *
 * Request handlers for the `slotChangeRequests` resource: Advising Student
 * single-slot change requests (req 40-48). Each handler is wired to its
 * method, path and role guard in routes/SlotChangeRequestsRoutes.js, mounted
 * at /api/slotChangeRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/slotChangeRequests — req 40 — Only while schedule is Ready for Student Review, before the advising deadline.
async function createRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/slotChangeRequests/mine — req 41 — My requests + Advisor/Coordinator response.
async function getMyRequests(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/slotChangeRequests/:id — req 42 — Withdraw my own Pending request.
async function withdrawRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/slotChangeRequests — req 43,44,45,46 — Advisor (own students) / Coordinator (all) list, search, filter.
async function listRequests(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/slotChangeRequests/:id/alternatives — req 47 — Compare current slot vs. alternatives, remaining seats, clashes.
async function getAlternatives(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/slotChangeRequests/:id/decide — req 48 — Approve (pick exact replacement slot, revalidate + atomic capacity update) or reject.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createRequest,
  getMyRequests,
  withdrawRequest,
  listRequests,
  getAlternatives,
  decideRequest,
};
