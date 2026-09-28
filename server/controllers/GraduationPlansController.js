/**
 * controllers/GraduationPlansController.js
 *
 * Request handlers for the `graduationPlans` resource: Advisor-authored
 * graduation plans + Coordinator acceptance (req 103-114). Each handler is
 * wired to its method, path and role guard in
 * routes/GraduationPlansRoutes.js, mounted at /api/graduationPlans.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/graduationPlans — req 103 — Assign every remaining course to a future term.
async function createPlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/graduationPlans/:id — req 104 — Edit while still Draft.
async function updatePlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/graduationPlans/:id — req 105 — Delete while still Draft.
async function deletePlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/graduationPlans/:id/submit — req 107 — Only when every course is assigned (or the one exception has an approved exit exam).
async function submitPlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/graduationPlans — req 110,111,112 — Advisor sees own; Coordinator sees all submitted; drafts stay private to their creator.
async function listPlans(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/graduationPlans/:id/decide — req 113 — Accept, or reject — rejection resets status straight back to Draft, no persisted Rejected state.
async function decidePlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/graduationPlans/mine — req 114 — Student's own accepted plan.
async function getMyAcceptedPlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createPlan,
  updatePlan,
  deletePlan,
  submitPlan,
  listPlans,
  decidePlan,
  getMyAcceptedPlan,
};
