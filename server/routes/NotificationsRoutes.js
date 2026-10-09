/**
 * routes/NotificationsRoutes.js
 *
 * Express router for the `notifications` resource: In-app notifications (req
 * 5, triggers in req 117-121). Mounted at /api/notifications by index.js.
 *
 * router.use(authenticate) makes every route below require a logged-in
 * session. No endpoint here is limited to particular roles in the
 * Requirements sheet, so there is no authorize(...).
 *
 * Deliverable: keep this file as the one list of the resource's endpoints.
 * When an endpoint is added or changed, update its line here, the matching
 * stub comment in the controller and the Postman collection together. Keep
 * literal paths (e.g. /mine) above parameterised ones (/:id), because
 * Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const controller = require("../controllers/NotificationsController");

const router = express.Router();

router.use(authenticate);

router.get("/mine", controller.getMyNotifications); // req 5 — List, newest first.
router.get("/mine/unread-count", controller.getMyUnreadCount); // req 5 follow-up — Just the unread count, for a lightweight badge.
router.patch("/mine/read-all", controller.markAllRead); // req 5 — Mark all of mine as read.
router.patch("/:id/read", controller.markRead); // req 5 — Mark one as read.

module.exports = router;
