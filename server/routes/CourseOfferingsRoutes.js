/**
 * routes/CourseOfferingsRoutes.js
 *
 * Express router for the `courseOfferings` resource: Course offerings +
 * their lecture/tutorial/lab slots (req 22-27). Mounted at
 * /api/courseOfferings by index.js.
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
const controller = require("../controllers/CourseOfferingsController");

const router = express.Router();

router.use(authenticate);

router.post("/", authorize("Administrator"), controller.createOffering); // req 22 — Create an offering with its slots for one term.
router.get("/", authorize("Administrator", "Coordinator", "Advisor", "AdvisingStudent"), controller.listOfferings); // req 23 — List offerings for a term. (Coordinator/Advisor read access added for templates and slot assignment; AdvisingStudent added so the req 57 preferred-groups picker can read published offerings.)
router.get("/clashes", authorize("Administrator"), controller.listClashes); // req 24/25 — Room and instructor clashes between the offerings of one term (?academicTerm=<id>), so the admin can fix them.
router.get("/:id", authorize("Administrator", "Coordinator", "Advisor", "AdvisingStudent"), controller.getOffering); // req 23 — Full offering detail incl. all slots. (Coordinator/Advisor read access added for req 75-77; AdvisingStudent for the same reason as above.)
router.post("/duplicate", authorize("Administrator"), controller.duplicateOfferings); // req 24 — Copy offerings from a source term into a target term as unpublished drafts (never copy enrollment/capacity/history).
router.patch("/:id", authorize("Administrator"), controller.updateOffering); // req 25 — Update an offering or one of its slots; must not create a clash or drop capacity below assignedCount.
router.delete("/:id", authorize("Administrator"), controller.deleteOffering); // req 26 — Delete an offering/slot; blocked while students are assigned.
router.patch("/:id/publish", authorize("Administrator"), controller.setPublicationStatus); // req 27 — Publish/unpublish; blocked if it would invalidate an active/processed schedule.

module.exports = router;
