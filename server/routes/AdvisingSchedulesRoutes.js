/**
 * routes/AdvisingSchedulesRoutes.js
 *
 * Express router for the `advisingSchedules` resource: Advising Student
 * draft-building workflow (req 40, 54*, 57-82, 49). *req54 lives under
 * transcripts. Mounted at /api/advisingSchedules by index.js.
 *
 * router.use(authenticate) makes every route below require a logged-in
 * session. authorize(...) adds a role guard with the roles the Requirements
 * sheet lists for that endpoint's req # (its "As a" column).
 *
 * The guards on req 31 and req 49 (which the sheet grants to both student
 * types) are narrowed to AdvisingStudent here, since this resource only
 * holds Advising Student schedules; the Normal Student side lives in
 * NormalSchedulesRoutes.js.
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
const controller = require("../controllers/AdvisingSchedulesController");

const router = express.Router();

router.use(authenticate);

router.get("/:studentId", authorize("AdvisingStudent", "Advisor", "Coordinator", "Administrator"), controller.getSchedule); // req 31,54 — Current draft/ready/processed schedule.
router.post("/:studentId", authorize("Advisor", "Coordinator"), controller.createDraft); // req 62 — Open a new draft, showing any submitted SchedulingPreference.
router.get("/:studentId/eligible-courses", authorize("Advisor", "Coordinator"), controller.listEligibleCourses); // req 70 — Published courses available to this student in the draft term.
router.get("/:studentId/credit-hours", authorize("Advisor", "Coordinator"), controller.getCreditHoursSummary); // req 73 — Selected, allowed, activated extra and remaining credit hours.
router.get("/:studentId/courses/:courseId/slots", authorize("Advisor", "Coordinator"), controller.listCourseSlots); // req 75 — A draft course's available lecture/tutorial/lab groups with remaining capacity.
router.patch("/:studentId/courses", authorize("Advisor", "Coordinator"), controller.editDraftCourses); // req 63,71,72 — Add/remove mandatory or non-mandatory courses.
router.patch("/:studentId/slots", authorize("Advisor", "Coordinator"), controller.assignOrChangeSlots); // req 75,76,77,78 — Assign/change/remove a lecture/tutorial/lab slot; atomic capacity update.
router.post("/:studentId/suggest-draft", authorize("Advisor", "Coordinator"), controller.suggestDraft); // Suggest a draft — Mandatory courses, then clash-free groups with seats and eligible courses up to the hours, by the student's preferences.
router.post("/:studentId/save-draft", authorize("Advisor", "Coordinator"), controller.saveDraft); // req 74 — Persist an incomplete draft.
router.get("/:studentId/validation-issues", authorize("Advisor", "Coordinator"), controller.getValidationIssues); // req 79 — Computed on read — never stored (missing courses, clashes, capacity, credit-hour limits).
router.post("/:studentId/ready-for-review", authorize("Advisor", "Coordinator"), controller.markReadyForReview); // req 80 — Only when complete + valid.
router.post("/:studentId/confirm-review", authorize("AdvisingStudent"), controller.confirmReview); // the student confirms the schedule they reviewed; only then can it be processed (req 81)
router.post("/:studentId/process", authorize("Advisor", "Coordinator"), controller.processSchedule); // req 81 — Finalize; blocked while a slot-change request is Pending. Writes a ScheduleActivityHistory entry.
router.post("/:studentId/reopen", authorize("Advisor", "Coordinator"), controller.reopenSchedule); // req 82 — Requires a reason; bumps `version`; writes a ScheduleActivityHistory entry.
router.get("/:studentId/download", authorize("AdvisingStudent"), controller.downloadSchedule); // req 49 — PDF export of the processed schedule.

router.patch("/:studentId/bachelor-project", authorize("Advisor", "Coordinator"), controller.setBachelorProject); // req 60

module.exports = router;
