/**
 * routes/FriendsRoutes.js
 *
 * Express router for friends between students (Sprint 3, new requirement), mounted at /api/friends. Normal and
 * Advising Students only; the handlers are in controllers/FriendsController.js.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/FriendsController");

const router = express.Router();
const STUDENTS = ["NormalStudent", "AdvisingStudent"];

router.use(authenticate);

router.get("/", authorize(...STUDENTS), controller.listFriends); // My friends, requests received and requests sent.
router.post("/requests", authorize(...STUDENTS), controller.sendRequest); // Send a request, by exact student ID or GUC email.
router.post("/requests/:id/accept", authorize(...STUDENTS), controller.acceptRequest); // Accept a request I received.
router.post("/requests/:id/decline", authorize(...STUDENTS), controller.declineRequest); // Decline a request I received.
router.delete("/requests/:id", authorize(...STUDENTS), controller.cancelRequest); // Cancel a request I sent.
router.delete("/:id", authorize(...STUDENTS), controller.removeFriend); // Remove a friend.
router.get("/:userId/schedule", authorize(...STUDENTS), controller.getFriendSchedule); // A friend's whole weekly timetable.
router.get("/:userId/compare", authorize(...STUDENTS), controller.compareSchedules); // My timetable and a friend's side by side, with what we share.
router.post("/:userId/join-group", authorize("NormalStudent"), controller.joinFriendGroup); // One-click swap request into my friend's group.

module.exports = router;
