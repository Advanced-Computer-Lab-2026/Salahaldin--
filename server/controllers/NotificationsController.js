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

const mongoose = require("mongoose");
const Notification = require("../models/Notification");

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// GET /api/notifications/mine — req 5 — List, newest first.
// Every role sees only the notifications addressed to them (recipient = the logged-in user).
async function getMyNotifications(req, res) {
  const notifications = await Notification.find({ recipient: req.user._id })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  res.json({ success: true, data: notifications, error: null });
}

// GET /api/notifications/mine/unread-count — req 5 follow-up — Just the count, so a page that
// only needs the badge number doesn't have to load the whole list.
async function getMyUnreadCount(req, res) {
  const count = await Notification.countDocuments({ recipient: req.user._id, isRead: false });
  res.json({ success: true, data: { unreadCount: count }, error: null });
}

// PATCH /api/notifications/mine/read-all — req 5 — Mark all of mine as read.
// Returns how many were unread before; calling it again is harmless and returns 0.
async function markAllRead(req, res) {
  const result = await Notification.updateMany({ recipient: req.user._id, isRead: false }, { $set: { isRead: true } });
  res.json({ success: true, data: { markedAsRead: result.modifiedCount }, error: null });
}

// PATCH /api/notifications/:id/read — req 5 — Mark one as read.
async function markRead(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid notification id");

  const notification = await Notification.findById(id);
  if (!notification) throw httpError(404, "Notification not found");
  if (String(notification.recipient) !== String(req.user._id)) {
    throw httpError(403, "Only your own notifications can be marked as read");
  }

  // Already read: nothing to change, answer with it as it is.
  if (!notification.isRead) {
    notification.isRead = true;
    await notification.save();
  }

  res.json({ success: true, data: notification, error: null });
}

module.exports = {
  getMyNotifications,
  getMyUnreadCount,
  markAllRead,
  markRead,
};
