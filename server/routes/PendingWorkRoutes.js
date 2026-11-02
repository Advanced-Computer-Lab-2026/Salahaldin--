/**
 * routes/PendingWorkRoutes.js
 *
 * Express router for the `pendingWork` resource: the Coordinator's
 * pending-work dashboard (req 122). Mounted at /api/pendingWork by index.js.
 * Read-only: statuses are computed from completed actions and can never be
 * overwritten through this resource.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/PendingWorkController");

const router = express.Router();

router.use(authenticate);

router.get("/", authorize("Coordinator"), controller.getDashboard); // req 122 — Students' workflow status, blocking step and requests awaiting action, grouped by student type, request type and Advisor.

module.exports = router;
