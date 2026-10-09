/**
 * routes/TranscriptsRoutes.js
 *
 * Express router for the `transcripts` resource: Academic history /
 * transcript (req 54-56). Mounted at /api/transcripts by index.js.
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
const controller = require("../controllers/TranscriptsController");

const router = express.Router();

router.use(authenticate);

router.get("/:studentId/mandatory-candidates", authorize("Advisor", "Coordinator"), controller.getMandatoryCourseCandidates); // req 61 — Failed/unattended, not passed or approved for removal; all terms.

router.get("/:studentId", authorize("AdvisingStudent", "Advisor", "Coordinator"), controller.getAcademicHistory); // req 54 — All attempts; current processed courses; remaining excludes passed/current courses.
router.get("/:studentId/years", authorize("AdvisingStudent", "Advisor", "Coordinator"), controller.getAttendedYears); // req 55 follow-up — This student's attended academic years, without needing req 54 first.
router.get("/:studentId/:year", authorize("AdvisingStudent", "Advisor", "Coordinator"), controller.getTranscriptForYear); // req 55 — One attended academic year's results.
router.get("/:studentId/:year/download", authorize("AdvisingStudent", "Advisor", "Coordinator"), controller.downloadTranscript); // req 56 — PDF export.

module.exports = router;
