/**
 * routes/UsersRoutes.js
 *
 * Express router for the `users` resource: Profiles, the Coordinator/Admin
 * student directory, and advisor management (req 4, 6-15, 50-53). Mounted at
 * /api/users by index.js.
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
const controller = require("../controllers/UsersController");

const router = express.Router();

router.use(authenticate);

router.get("/me/wallet", authorize("AdvisingStudent"), controller.getMyWallet); // req 89 — Own wallet balance and transaction history.

router.get("/me", controller.getMyProfile); // req 4 — Return the fields applicable to the caller's own role.
router.get("/", authorize("Coordinator", "Administrator"), controller.listStudents); // req 6,7,8,9 — List/search/filter all students (Coordinator/Administrator). Query params: search, plus one per filterable field.
router.get("/studentFilters", authorize("Coordinator", "Administrator"), controller.getStudentFilterOptions); // req 8 — Values for the student filter dropdowns (types, majors, semesters, standings, statuses, blocking steps, advisors).
router.get("/advisors/lookup", authorize("Coordinator"), controller.lookupAdvisor); // req 11 — Show an advisor's full name for a typed GUC email before adding them (adds nothing).
router.get("/advisors", authorize("Coordinator", "Administrator", "Advisor"), controller.listAdvisors); // req 8,11,12,14,52 — List advisors for dropdowns and the advisor filter.
router.get("/advisors/students", authorize("Advisor"), controller.listAdvisingStudentsForAdvisor); // req 50-52 — Advisor directory with search and combined filters.
router.get("/staff", authorize("Administrator"), controller.listStaff); // req 10 follow-up — List staff (Advisor/Coordinator/Administrator) so any of them can be found to activate/deactivate.
router.get("/:id/advising-summary", authorize("Advisor", "Coordinator", "Administrator"), controller.getAdvisingSummary); // req 59 — Advising reason, credit-hour allowance, schedule status and bachelor-project eligibility.
router.get("/:id", authorize("Coordinator", "Administrator", "Advisor"), controller.getStudentDetail); // req 9, 53 — Open one student from the search/filter results.
router.patch("/:id/status", authorize("Administrator"), controller.setActiveStatus); // req 10 — Activate/deactivate a user (Administrator).
router.post("/advisors", authorize("Coordinator"), controller.addAdvisor); // req 11 — Coordinator adds an existing Advisor by valid GUC email and receives the full name.
router.delete("/advisors/:id", authorize("Coordinator"), controller.removeAdvisor); // req 12 — Remove an advisor; keep their past actions in history.
router.patch("/:studentId/advisor", authorize("Coordinator"), controller.assignAdvisor); // req 14 — Assign/reassign an advising student's advisor, preserving schedule/request history.

module.exports = router;
