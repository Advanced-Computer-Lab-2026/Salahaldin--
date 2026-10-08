/**
 * controllers/NormalSchedulesController.js
 *
 * Request handlers for the `normalSchedules` resource: Normal Student
 * schedule viewing + whole-schedule swap eligibility (req 31-34, 49). Each
 * handler is wired to its method, path and role guard in
 * routes/NormalSchedulesRoutes.js, mounted at /api/normalSchedules.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const ScheduleReadService = require("../services/ScheduleReadService");
const ScheduleViewService = require("../services/ScheduleViewService");
const PdfService = require("../services/PdfService");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const AcademicTerm = require("../models/AcademicTerm");
const { getCurrentTerm } = require("../services/WorkflowStatusService");
const { toTemplateView } = require("../services/TemplateViewService");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// The sorted, distinct course codes of a schedule or template whose courses[].course is populated.
const courseCodeSet = (doc) => [...new Set((doc.courses || []).map((c) => c.course?.courseCode).filter(Boolean))].sort();

// GET /api/normalSchedules/:studentId — req 31,32,33 — Weekly schedule, registered courses, credit hours.
// Optional query: ?academicTermId=<id> (defaults to the current term, WorkflowStatusService.getCurrentTerm).
async function getSchedule(req, res) {
  const data = await ScheduleViewService.getWeeklySchedule({
    viewer: req.user,
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
    kind: "normal",
  });
  res.status(200).json({ success: true, data, error: null });
}

// GET /api/normalSchedules/:studentId/swap-eligible-groups — req 34 — Groups whose course-code set exactly matches this student's.
// Optional query: ?academicTermId=<id> (defaults to the current term, like req 31).
// A Normal Student sees, for a whole-schedule swap, the other standard schedule groups (templates, req 28) of
// the same term and major whose registered course codes are exactly theirs: no extra and no missing subject.
// CS and DMET groups never match each other (they have their own tutorials), and the student's own group is left out.
// 200 -> { academicTerm, currentGroup: { groupNumber, courseCodes }, groups: [{ _id, groupNumber, lectureGroups,
//          courses: [{ course, groups, slots }], totalCreditHours, weekly }] } sorted by group number; groups can be [].
// 400 -> bad id. 403 -> another student's id. 404 -> no such term, or no schedule in that term yet.
async function getSwapEligibleGroups(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)) throw httpError(400, "Invalid studentId");
  if (academicTermId !== undefined && (typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId))) {
    throw httpError(400, "Invalid academicTermId");
  }
  if (String(req.user._id) !== studentId.toLowerCase()) throw httpError(403, "You may only see swap groups for your own schedule");

  const term = academicTermId
    ? await AcademicTerm.findById(academicTermId).select("year season").lean()
    : await getCurrentTerm();
  if (!term) throw httpError(404, "Academic term not found");

  const schedule = await NormalStudentSchedule.findOne({ student: req.user._id, academicTerm: term._id })
    .populate("courses.course", "courseCode")
    .lean();
  if (!schedule) throw httpError(404, `You have no schedule in ${term.season} ${term.year} yet, so there is no group to swap with.`);
  const myCodes = courseCodeSet(schedule);

  // Same term and major; exactly the same course codes; not the student's own group.
  const templates = await StandardScheduleTemplate.find({ academicTerm: term._id, major: req.user.major })
    .populate("courses.course", "courseCode")
    .lean();
  const eligible = templates
    .filter((t) => t.groupNumber !== schedule.groupNumber)
    .filter((t) => courseCodeSet(t).join("|") === myCodes.join("|"))
    .sort((a, b) => a.groupNumber - b.groupNumber);

  const groups = await Promise.all(
    eligible.map(async (t) => {
      const view = await toTemplateView(t._id);
      const lectureGroups = [...new Set(view.courses.map((c) => c.groups.lecture).filter((g) => g !== null))].sort((a, b) => a - b);
      return {
        _id: view._id,
        groupNumber: view.groupNumber, // the tutorial number (study group 23 attends tutorial 23)
        lectureGroups,
        courses: view.courses,
        totalCreditHours: view.totalCreditHours,
        weekly: view.weekly,
      };
    })
  );

  res.status(200).json({
    success: true,
    data: {
      academicTerm: { _id: term._id, year: term.year, season: term.season },
      currentGroup: { groupNumber: schedule.groupNumber ?? null, courseCodes: myCodes },
      groups,
    },
    error: null,
  });
}

// GET /api/normalSchedules/:studentId/download — req 49 — PDF export of the processed schedule.
async function downloadSchedule(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId) || typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
    throw Object.assign(new Error("Valid studentId and explicit academicTermId are required"), { statusCode: 400 });
  }
  if (req.user.role !== "NormalStudent" || String(req.user._id) !== studentId.toLowerCase()) {
    throw Object.assign(new Error("Only your own normal schedule may be downloaded"), { statusCode: 403 });
  }
  const { term, schedule } = await ScheduleReadService.readForTerm(req.user._id, academicTermId, req.user.role);
  const data = ScheduleReadService.exportData({ _id: req.user._id, fullName: req.user.fullName, studentId: req.user.studentId, role: req.user.role }, term, schedule);
  const pdf = await PdfService.buildSchedulePdf(data);
  res.type("application/pdf");
  res.attachment(`schedule-${req.user._id}-${term._id}.pdf`);
  res.send(pdf);
}

module.exports = {
  getSchedule,
  getSwapEligibleGroups,
  downloadSchedule,
};
