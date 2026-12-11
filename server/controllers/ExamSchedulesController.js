/**
 * controllers/ExamSchedulesController.js
 *
 * Request handlers for the `examSchedules` resource: a student's own exams of a published exam timetable (exam
 * timetabling, req TBD (exams), step 7). Wired in routes/ExamSchedulesRoutes.js, mounted at /api/examSchedules.
 * The work is in services/ExamScheduleService.js; handlers throw and never catch, and ErrorHandlerMiddleware.js turns
 * an error into the response. Successful JSON uses the envelope { success: true, data, error: null }.
 */

const ExamScheduleService = require("../services/ExamScheduleService");
const PdfService = require("../services/PdfService");

const me = (user) => ({ _id: user._id, fullName: user.fullName, studentId: user.studentId });
const readQuery = (query) => ({ academicTerm: query.academicTerm, kind: query.kind });

// GET /api/examSchedules/mine?academicTerm=&kind= — req TBD (exams) — the student's exams of a published timetable
// (in a Winter or Spring Final each also says when its second-chance midterm is). academicTerm defaults to the current term; kind to the Final if it is published, else the
// Midterm. Rows are sorted by date then time and carry the student's own flags (clash, overloadDay).
// 200 -> { student, academicTerm, period: { _id, kind, startDate, endDate, publishedAt, revision }, exams: [{ examId,
//          type, label, course, date, weekday, session, startTime, endTime, rooms: [code], secondChance, flags }], summary }
// 400 invalid academicTerm or kind · 404 term not found, or "Exam timetable not published yet".
async function getMine(req, res) {
  res.json({ success: true, data: await ExamScheduleService.forStudent(me(req.user), readQuery(req.query)), error: null });
}

// GET /api/examSchedules/mine/download?academicTerm=&kind= — req TBD (exams) — the same list as a PDF.
// 200 application/pdf · 400 / 404 as GET /mine.
async function downloadMine(req, res) {
  const data = await ExamScheduleService.forStudent(me(req.user), readQuery(req.query));
  const pdf = await PdfService.buildExamSchedulePdf(data);
  res.type("application/pdf");
  res.attachment(`exam-schedule-${data.academicTerm.season}-${data.academicTerm.year}-${data.period.kind}.pdf`.toLowerCase());
  res.send(pdf);
}

module.exports = { getMine, downloadMine };
