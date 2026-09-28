/**
 * routes/NormalSchedulesRoutes.js
 *
 * Express router for the `normalSchedules` resource: Normal Student schedule
 * viewing + whole-schedule swap eligibility (req 31-34, 49). Mounted at
 * /api/normalSchedules by index.js.
 *
 * router.use(authenticate) makes every route below require a logged-in
 * session. authorize(...) adds a role guard with the roles the Requirements
 * sheet lists for that endpoint's req # (its "As a" column).
 *
 * The guards on req 31 and req 49 (which the sheet grants to both student
 * types) are narrowed to NormalStudent here, since this resource only holds
 * Normal Student schedules; the Advising Student side lives in
 * AdvisingSchedulesRoutes.js.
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
const controller = require("../controllers/NormalSchedulesController");

const router = express.Router();

router.use(authenticate);

router.get("/:studentId", authorize("NormalStudent", "Advisor", "Coordinator", "Administrator"), controller.getSchedule); // req 31,32,33 — Weekly schedule, registered courses, credit hours.
router.get("/:studentId/swap-eligible-groups", authorize("NormalStudent"), controller.getSwapEligibleGroups); // req 34 — Groups whose course-code set exactly matches this student's.
router.get("/:studentId/download", authorize("NormalStudent"), controller.downloadSchedule); // req 49 — PDF export of the processed schedule.

module.exports = router;
