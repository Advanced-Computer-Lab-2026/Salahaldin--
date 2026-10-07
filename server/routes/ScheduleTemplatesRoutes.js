/**
 * routes/ScheduleTemplatesRoutes.js
 *
 * Express router for the `scheduleTemplates` resource: Standard schedule
 * templates for Normal Students (req 28-30). Mounted at
 * /api/scheduleTemplates by index.js.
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
const controller = require("../controllers/ScheduleTemplatesController");

const router = express.Router();

router.use(authenticate);

router.get("/", authorize("Coordinator", "Administrator"), controller.listTemplates); // no req # — List a term's templates (needed by req 28-30 pages). Administrator: read-only.
router.get("/:id", authorize("Coordinator", "Administrator"), controller.getTemplate); // no req # — One template with every session and the weekly view.
router.post("/", authorize("Coordinator"), controller.createTemplate); // req 28 — Create a template for a major+semester+group.
router.patch("/:id", authorize("Coordinator"), controller.updateTemplate); // req 29 — Update a template.
router.post("/:id/assign-students", authorize("Coordinator"), controller.assignStudentsToGroup); // req 30 — Assign/reassign Normal Students to this group; snapshots the template into NormalStudentSchedule.

module.exports = router;
