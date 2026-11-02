/**
 * routes/MandatoryCourseRemovalRequestsRoutes.js
 *
 * Express router for the `mandatoryCourseRemovalRequests` resource:
 * Advisor-requested, Coordinator-approved mandatory-course removals (req
 * 63-69). Mounted at /api/mandatoryCourseRemovalRequests by index.js.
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
const controller = require("../controllers/MandatoryCourseRemovalRequestsController");

const router = express.Router();

router.use(authenticate);

router.post("/", authorize("Advisor"), controller.createRequest); // req 64 — Advisor requests removal + reason.
router.get("/", authorize("Coordinator"), controller.listRequests); // req 65,66,67 — Coordinator list/search/filter. Query: search, advisor, status, submittedFrom, submittedTo.
router.get("/:id", authorize("Coordinator"), controller.getRequest); // req 68 — Open one request from the displayed results.
router.post("/:id/decide", authorize("Coordinator"), controller.decideRequest); // req 69 — Approve removes the course from the mandatory list + any unprocessed draft.

module.exports = router;
