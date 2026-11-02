/**
 * routes/ExitExamRequestsRoutes.js
 *
 * Express router for the `exitExamRequests` resource: Exit-exam requests for
 * a single unplaceable failed course (req 108-109, 115). Mounted at
 * /api/exitExamRequests by index.js.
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
const controller = require("../controllers/ExitExamRequestsController");

const router = express.Router();

router.use(authenticate);

router.get("/mine", authorize("AdvisingStudent"), controller.getMyRequestStatus); // req 115 — Student's own requests: status + Coordinator response.
router.get("/eligibility/:studentId", authorize("Advisor"), controller.getEligibility); // req 108 — Does the student have exactly one remaining failed course, and no live request?
router.get("/", authorize("Advisor", "Coordinator"), controller.listRequests); // req 108, 109 — Coordinator: all; Advisor: own + assigned students. Query: search, status, advisor, submittedFrom, submittedTo.
router.post("/", authorize("Advisor"), controller.createRequest); // req 108 — Advisor requests, with justification. Body: studentId, courseId, justification.
router.get("/:id", authorize("Advisor", "Coordinator"), controller.getRequest); // req 109 — One request's details.
router.post("/:id/decide", authorize("Coordinator"), controller.decideRequest); // req 109 — Coordinator approve/reject. Body: decision, responseNote.

module.exports = router;
