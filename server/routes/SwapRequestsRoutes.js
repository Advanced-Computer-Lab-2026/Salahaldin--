/**
 * routes/SwapRequestsRoutes.js
 *
 * Express router for the `swapRequests` resource: Normal Student
 * whole-schedule swaps (req 35-39). Mounted at /api/swapRequests by
 * index.js.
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
const controller = require("../controllers/SwapRequestsController");

const router = express.Router();

router.use(authenticate);

router.get("/form", authorize("NormalStudent"), controller.getSwapForm); // req 35 — What the swap form shows: current group + schedule (read-only), eligible groups, deadline, active request.
router.post("/", authorize("NormalStudent"), controller.createSwapRequest); // req 35 — Snapshot current group + course set; store desired group numbers.
router.get("/mine", authorize("NormalStudent"), controller.getMyRequests); // req 38 — My submitted/completed requests.
router.get("/open", authorize("NormalStudent"), controller.getOpenEligibleRequests); // req 36 — Open requests I'm eligible to complete (identity hidden).
router.post("/:id/complete", authorize("NormalStudent"), controller.completeSwap); // req 37 — Revalidate everything, then atomically exchange both students' groups/slots.
router.delete("/:id", authorize("NormalStudent"), controller.withdrawSwapRequest); // req 39 — Withdraw my own open request.

module.exports = router;
