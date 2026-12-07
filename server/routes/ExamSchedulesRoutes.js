/**
 * routes/ExamSchedulesRoutes.js
 *
 * Express router for the `examSchedules` resource: a student's own exams of a published exam timetable (exam
 * timetabling, req TBD (exams), step 7). Mounted at /api/examSchedules by index.js. Handlers are in
 * controllers/ExamSchedulesController.js.
 *
 * router.use(authenticate) makes every route below require a logged-in session. Keep literal paths above
 * parameterised ones, because Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/ExamSchedulesController");

const router = express.Router();

router.use(authenticate);

router.get("/mine", authorize("NormalStudent", "AdvisingStudent"), controller.getMine); // req TBD (exams) — My exams (?academicTerm=&kind=); 404 before publish.
router.get("/mine/download", authorize("NormalStudent", "AdvisingStudent"), controller.downloadMine); // req TBD (exams) — My exams as a PDF.

module.exports = router;
