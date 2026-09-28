/**
 * controllers/CalendarIntegrationController.js
 *
 * Request handlers for the `calendarIntegration` resource: Google Calendar
 * OAuth + sync (req 116). Each handler is wired to its method, path and role
 * guard in routes/CalendarIntegrationRoutes.js, mounted at
 * /api/calendarIntegration.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// GET /api/calendarIntegration/google/connect — req 116 — Kick off the OAuth consent flow.
async function startGoogleOAuth(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/calendarIntegration/google/callback — req 116 — Exchange the code for tokens; store on CalendarIntegration.
async function googleOAuthCallback(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/calendarIntegration/sync — req 116 — Push the student's processed schedule as recurring calendar events.
async function syncSchedule(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  startGoogleOAuth,
  googleOAuthCallback,
  syncSchedule,
};
