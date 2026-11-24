/**
 * routes/ActivityHistoryRoutes.js
 *
 * Express router for the `activityHistory` resource: Automatic schedule
 * processing/reopening audit log (req 123-126). Mounted at
 * /api/activityHistory by index.js.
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
const controller = require("../controllers/ActivityHistoryController");

const router = express.Router();

router.use(authenticate);

router.get("/", authorize("Coordinator", "Administrator"), controller.listAllHistory); // req 123,124,125 — Global history — req 124 filter: ?action=Processed|Reopened&from=<date>&to=<date> (inclusive; a plain date is a whole Cairo day); req 125 &search=<text> keeps entries whose student ID, or whose staff member name or GUC email, contains it.
router.get("/export", authorize("Coordinator", "Administrator"), controller.exportHistory); // req 126 — Export the currently filtered view as a PDF: same action/from/to/search as the list, plus optional ?studentId=<id> for one student; times in Cairo.
router.get("/:studentId", authorize("Coordinator", "Administrator", "Advisor"), controller.listHistoryForStudent); // req 123 — One advising student's history (an Advisor: only their own students), newest first (an empty list when none; 404 when the id is not an advising student). Takes the same req 124 filters and req 125 search.

module.exports = router;
