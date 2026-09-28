/**
 * routes/CalendarIntegrationRoutes.js
 *
 * Express router for the `calendarIntegration` resource: Google Calendar
 * OAuth + sync (req 116). Mounted at /api/calendarIntegration by index.js.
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
const controller = require("../controllers/CalendarIntegrationController");

const router = express.Router();

router.use(authenticate);

router.get("/google/connect", authorize("NormalStudent", "AdvisingStudent"), controller.startGoogleOAuth); // req 116 — Kick off the OAuth consent flow.
router.get("/google/callback", authorize("NormalStudent", "AdvisingStudent"), controller.googleOAuthCallback); // req 116 — Exchange the code for tokens; store on CalendarIntegration.
router.post("/sync", authorize("NormalStudent", "AdvisingStudent"), controller.syncSchedule); // req 116 — Push the student's processed schedule as recurring calendar events.

module.exports = router;
