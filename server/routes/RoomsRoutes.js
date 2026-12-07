/**
 * routes/RoomsRoutes.js
 *
 * Express router for the `rooms` resource: the exam rooms (exam timetabling, req TBD (exams)). Mounted at /api/rooms
 * by index.js. Handlers are in controllers/RoomsController.js.
 *
 * router.use(authenticate) makes every route below require a logged-in session. The Administrator manages rooms;
 * the Coordinator reads them (the clash report and exam moves show where exams sit). There is no DELETE: a room is
 * deactivated with PATCH { isActive: false }.
 *
 * Keep literal paths above parameterised ones (/:id), because Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/RoomsController");

const router = express.Router();

router.use(authenticate);

router.get("/", authorize("Administrator", "Coordinator"), controller.listRooms); // req TBD (exams) — List exam rooms (?active=true|false).
router.post("/", authorize("Administrator"), controller.createRoom); // req TBD (exams) — Add an exam room.
router.get("/:id", authorize("Administrator", "Coordinator"), controller.getRoom); // req TBD (exams) — One exam room.
router.patch("/:id", authorize("Administrator"), controller.updateRoom); // req TBD (exams) — Change, deactivate or reactivate an exam room.

module.exports = router;
