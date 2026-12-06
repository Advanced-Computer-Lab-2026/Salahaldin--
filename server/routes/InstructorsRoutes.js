/**
 * routes/InstructorsRoutes.js
 *
 * Express router for instructors (Sprint 3, new requirement), mounted at /api/instructors by index.js. Instructor role
 * only; the handlers are in controllers/InstructorsController.js. An instructor logs in with POST /api/auth/login like
 * every other account, and reads their own profile with GET /api/users/me.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/InstructorsController");

const router = express.Router();

router.use(authenticate);

router.get("/me/schedule", authorize("Instructor"), controller.getMySchedule); // My weekly sessions in a term (default: current term).
router.get("/me/groups", authorize("Instructor"), controller.getMyGroups); // The tutorial and lab groups I teach, with how many students each has.
router.get("/me/groups/:offeringId/:type/:groupNumber/students", authorize("Instructor"), controller.getGroupStudents); // The students in one of my groups.

module.exports = router;
