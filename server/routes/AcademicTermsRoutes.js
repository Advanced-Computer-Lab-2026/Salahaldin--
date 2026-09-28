/**
 * routes/AcademicTermsRoutes.js
 *
 * Express router for the `academicTerms` resource: Academic term CRUD (req
 * 16-17). Mounted at /api/academicTerms by index.js.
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
const controller = require("../controllers/AcademicTermsController");

const router = express.Router();

router.use(authenticate);

router.post("/", authorize("Administrator"), controller.createTerm); // req 16 — Create a term with its registration/advising/deadline dates.
router.get("/", controller.listTerms); // no req # — List terms.
router.patch("/:id", authorize("Administrator"), controller.updateTerm); // req 17 — Update a term's dates.

module.exports = router;
