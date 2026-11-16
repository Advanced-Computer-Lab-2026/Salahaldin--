/**
 * routes/SlotChangeRequestsRoutes.js
 *
 * Express router for the `slotChangeRequests` resource: Advising Student
 * single-slot change requests (req 40-48). Mounted at
 * /api/slotChangeRequests by index.js.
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
const controller = require("../controllers/SlotChangeRequestsController");

const router = express.Router();

router.use(authenticate);

router.post("/", authorize("AdvisingStudent"), controller.createRequest); // req 40 — Only while schedule is Ready for Student Review, before the advising deadline.
router.get("/mine", authorize("AdvisingStudent"), controller.getMyRequests); // req 41 — My requests + Advisor/Coordinator response.
router.delete("/:id", authorize("AdvisingStudent"), controller.withdrawRequest); // req 42 — Withdraw my own Pending request.
router.get("/", authorize("Advisor", "Coordinator"), controller.listRequests); // req 43,44,45 — Advisor (own students) / Coordinator (all) list, search, filter.
router.get("/:id", authorize("Advisor", "Coordinator"), controller.getRequest); // req 46 — Open one request from the list, search or filter results. (After /mine, so "mine" never reads as an id.)
router.get("/:id/alternatives", authorize("Advisor", "Coordinator"), controller.getAlternatives); // req 47 — Compare current slot vs. alternatives, remaining seats, clashes.
router.post("/:id/decide", authorize("Advisor", "Coordinator"), controller.decideRequest); // req 48 — Approve (pick exact replacement slot, revalidate + atomic capacity update) or reject.

module.exports = router;
