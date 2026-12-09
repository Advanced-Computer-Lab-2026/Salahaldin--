/**
 * routes/ExamPeriodsRoutes.js
 *
 * Express router for the `examPeriods` resource: a term's Midterm and Final exam periods and their exams (exam
 * timetabling, req TBD (exams)). Mounted at /api/examPeriods by index.js. Handlers are in
 * controllers/ExamPeriodsController.js.
 *
 * router.use(authenticate) makes every route below require a logged-in session. The Coordinator owns exam periods:
 * creates, changes and deletes them, generates and publishes timetables, marks courses that have no exam, moves exams
 * (seeing the impact first) and manages second-chance midterm lists. The Administrator can only look: every GET below
 * except /defaults (which only feeds the create form) is open to them, and every change is Coordinator only.
 *
 * Keep literal paths above parameterised ones (/:id), because Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/ExamPeriodsController");

const router = express.Router();

router.use(authenticate);

router.get("/defaults", authorize("Coordinator"), controller.getDefaults); // req TBD (exams) — Allowed kinds and default sessions for a term.
router.get("/", authorize("Coordinator", "Administrator"), controller.listPeriods); // req TBD (exams) — List exam periods (?academicTerm=).
router.post("/", authorize("Coordinator"), controller.createPeriod); // req TBD (exams) — Create a Midterm or Final period and its exams.
router.get("/:id", authorize("Coordinator", "Administrator"), controller.getPeriod); // req TBD (exams) — One exam period with its exam days.
router.patch("/:id", authorize("Coordinator"), controller.updatePeriod); // req TBD (exams) — Change dates, holidays, sessions or exams per day.
router.delete("/:id", authorize("Coordinator"), controller.deletePeriod); // req TBD (exams) — Delete a Draft period and its exams.
router.post("/:id/generate", authorize("Coordinator"), controller.generatePeriod); // req TBD (exams) — Generate the timetable and assign rooms.
router.post("/:id/publish", authorize("Coordinator"), controller.publishPeriod); // req TBD (exams) — Publish the timetable to students (revision +1, notifies them).
router.get("/:id/timetable/download", authorize("Coordinator", "Administrator"), controller.downloadTimetable); // req TBD (exams) — The timetable as a PDF (?major=&semester=).
router.get("/:id/timetable", authorize("Coordinator", "Administrator"), controller.getTimetable); // req TBD (exams) — The timetable grid (?major=&semester=).
router.get("/:id/clashes", authorize("Coordinator", "Administrator"), controller.getClashes); // req TBD (exams) — The clash report (?type=).
router.get("/:id/exams", authorize("Coordinator", "Administrator"), controller.listExams); // req TBD (exams) — The period's exams (?status=).
router.get("/:id/exams/:examId/secondChance", authorize("Coordinator", "Administrator"), controller.getSecondChance); // req TBD (exams) — An exam's second-chance sitting and students.
router.post("/:id/exams/:examId/secondChance", authorize("Coordinator"), controller.addSecondChanceStudent); // req TBD (exams) — Add a student who missed the midterm.
router.delete("/:id/exams/:examId/secondChance/:studentId", authorize("Coordinator"), controller.removeSecondChanceStudent); // req TBD (exams) — Take a student off the list.
router.get("/:id/exams/:examId/options", authorize("Coordinator", "Administrator"), controller.getMoveOptions); // req TBD (exams) — Every place the exam could move to, with its impact.
router.get("/:id/exams/:examId/preview", authorize("Coordinator", "Administrator"), controller.previewMove); // req TBD (exams) — One move in detail (?date=&session=).
router.get("/:id/exams/:examId/history", authorize("Coordinator", "Administrator"), controller.getExamHistory); // req TBD (exams) — The exam's moves.
router.patch("/:id/exams/:examId", authorize("Coordinator"), controller.moveExam); // req TBD (exams) — Move an exam (409 + impact without confirm).
router.patch("/:id/exams/:examId/status", authorize("Coordinator"), controller.setExamStatus); // req TBD (exams) — Mark a course NoExam, or back to Unplaced.

module.exports = router;
