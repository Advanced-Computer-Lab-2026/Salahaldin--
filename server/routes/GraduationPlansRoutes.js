/**
 * routes/GraduationPlansRoutes.js
 *
 * Express router for the `graduationPlans` resource: Advisor-authored
 * graduation plans + Coordinator acceptance (req 103-114). Mounted at
 * /api/graduationPlans by index.js.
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
const controller = require("../controllers/GraduationPlansController");

const router = express.Router();

router.use(authenticate);

router.get("/mine", authorize("AdvisingStudent"), controller.getMyAcceptedPlan); // req 114 — Student's own accepted plan (null until one is accepted). Literal path, so it stays above /:id.
router.post("/", authorize("Advisor"), controller.createPlan); // req 103 — Assign every remaining course to a future term. req 106 — body `unfinished: true` saves an incomplete plan as a private draft.
router.get("/draft/:studentId", authorize("Advisor"), controller.getMyDraft); // req 104 — The Advisor's own draft for a student (or null), so the plan page can reopen it. Literal path, so it stays above /:id.
router.get("/status/:studentId", authorize("Advisor", "Coordinator"), controller.getPlanStatus); // req 103-107 — Where the student's plan stands: the Submitted/Accepted one, the caller's own draft and any rejection note, canCreate and why not. Never another Advisor's draft. Literal path, so it stays above /:id.
router.patch("/:id", authorize("Advisor"), controller.updatePlan); // req 104 — Edit while still Draft; only its creator; a submitted plan is 409.
router.delete("/:id", authorize("Advisor"), controller.deletePlan); // req 105 — Delete while still Draft; only its creator; a submitted plan is 409.
router.post("/:id/submit", authorize("Advisor"), controller.submitPlan); // req 107 — Only when every course is assigned (or the one exception has an approved exit exam); only its creator; the plan is then read-only (update/delete 409) and the Coordinator is notified.
router.get("/", authorize("Advisor", "Coordinator"), controller.listPlans); // req 110,111,112 — Advisor sees own; Coordinator sees all submitted; drafts stay private to their creator. Query: status, advisor, submittedFrom, submittedTo, search.
router.get("/:id", authorize("Advisor", "Coordinator"), controller.getPlan); // req 110, 113 — One plan, courses grouped by term; a draft only for its creator.
router.post("/:id/decide", authorize("Coordinator"), controller.decidePlan); // req 113 — Accept, or reject — rejection resets status straight back to Draft, no persisted Rejected state. Body: decision (Accepted | Rejected), responseNote.

module.exports = router;
