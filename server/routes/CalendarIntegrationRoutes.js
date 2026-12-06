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

router.get("/google/connect", authorize("NormalStudent", "AdvisingStudent"), controller.startGoogleOAuth); // req 116 — Kick off the OAuth consent flow: answers { url } (Google's consent page); a random `state` is kept in the session. 503 until the server has a Google client.
router.get("/google/callback", authorize("NormalStudent", "AdvisingStudent"), controller.googleOAuthCallback); // req 116 — Google redirects the BROWSER here: check `state`, exchange the code for tokens, store them on CalendarIntegration, then redirect back to the schedule page with ?calendar=connected|denied|error.
router.get("/status", authorize("NormalStudent", "AdvisingStudent"), controller.getStatus); // req 116 — { connected, provider, connectedAt, lastSyncedAt, examSyncs }; never the tokens.
router.post("/sync", authorize("NormalStudent", "AdvisingStudent"), controller.syncSchedule); // req 116 — Push the student's processed schedule as weekly recurring events over the teaching period (Africa/Cairo); replaces the previous sync's events. 409 when not connected, no schedule, or not processed.
router.post("/exams/sync", authorize("NormalStudent", "AdvisingStudent"), controller.syncExams); // exam timetabling (step 7) — Add my exams of a published exam timetable ({ academicTerm?, kind? }); replaces that period's events. 409 when not connected or not published.
router.delete("/", authorize("NormalStudent", "AdvisingStudent"), controller.disconnect); // req 116 — Disconnect: remove our class and exam events, revoke the access at Google, forget the tokens.

module.exports = router;
