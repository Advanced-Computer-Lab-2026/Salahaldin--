/**
 * routes/PreferencesRoutes.js
 *
 * Express router for the `preferences` resource: Advising Student scheduling
 * preferences (req 57-58). Mounted at /api/preferences by index.js.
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
const controller = require("../controllers/PreferencesController");

const router = express.Router();

router.use(authenticate);

router.put("/:studentId", authorize("AdvisingStudent"), controller.upsertPreferences); // req 57 — Submit or update — one document per student per term.
router.get("/:studentId", authorize("Advisor", "Coordinator", "AdvisingStudent"), controller.getPreferences); // req 58 — Advisor/Coordinator view while building the draft; an Advising Student may read only their own (to edit them, req 57).

module.exports = router;
