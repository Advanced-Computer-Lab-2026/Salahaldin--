/**
 * controllers/NotificationsController.js
 *
 * Request handlers for the `notifications` resource: In-app notifications
 * (req 5, triggers in req 117-121). Each handler is wired to its method,
 * path and role guard in routes/NotificationsRoutes.js, mounted at
 * /api/notifications.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// GET /api/notifications/mine — req 5 — List, newest first.
async function getMyNotifications(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/notifications/:id/read — req 5 — Mark one as read.
async function markRead(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getMyNotifications,
  markRead,
};
