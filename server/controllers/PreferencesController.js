/**
 * controllers/PreferencesController.js
 *
 * Request handlers for the `preferences` resource: Advising Student
 * scheduling preferences (req 57-58). Each handler is wired to its method,
 * path and role guard in routes/PreferencesRoutes.js, mounted at
 * /api/preferences.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// PUT /api/preferences/:studentId — req 57 — Submit or update — one document per student per term.
async function upsertPreferences(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/preferences/:studentId — req 58 — Advisor/Coordinator view while building the draft.
async function getPreferences(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  upsertPreferences,
  getPreferences,
};
