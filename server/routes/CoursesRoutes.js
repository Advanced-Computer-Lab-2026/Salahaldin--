/**
 * routes/CoursesRoutes.js
 *
 * Express router for the `courses` resource: Course catalogue CRUD + CSV
 * import (req 18-21, 128). Mounted at /api/courses by index.js.
 *
 * router.use(authenticate) makes every route below require a logged-in
 * session. authorize(...) adds a role guard with the roles the Requirements
 * sheet lists for that endpoint's req # (its "As a" column).
 *
 * Deliverable: keep this file as the one list of the resource's endpoints.
 * When an endpoint is added or changed, update its line here, the matching
 * stub comment in the controller and the Postman collection together. Keep
 * literal paths (e.g. /mine) above parameterised ones (/:id), because
 * Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/CoursesController");

const router = express.Router();

router.use(authenticate);

router.post("/", authorize("Administrator"), controller.createCourse); // req 18 — Create a catalogue course.
router.get("/", authorize("Administrator", "Coordinator", "Advisor"), controller.listCourses); // req 19 — List/view the catalogue. (Coordinator/Advisor read access added for templates, graduation plans and extra hours.)
router.get("/:id", authorize("Administrator", "Coordinator", "Advisor"), controller.getCourse); // req 19 — The details of one catalogue course.
router.get("/:id/usage", authorize("Administrator"), controller.getCourseUsage); // req 21 — What still uses the course (the checks DELETE runs), with canDelete and the reason.
router.patch("/:id", authorize("Administrator"), controller.updateCourse); // req 20 — Update a catalogue course.
router.delete("/:id", authorize("Administrator"), controller.deleteCourse); // req 21 — Delete a catalogue course.
router.post("/import", authorize("Administrator"), controller.importCoursesCsv); // req 128 — Validate + bulk upsert courses from a CSV; reject the whole file if any row is invalid.

module.exports = router;
