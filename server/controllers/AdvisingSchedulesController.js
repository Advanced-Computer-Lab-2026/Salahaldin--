/**
 * controllers/AdvisingSchedulesController.js
 *
 * Request handlers for the `advisingSchedules` resource: Advising Student
 * draft-building workflow (req 40, 54*, 57-82, 49). *req54 lives under
 * transcripts. Each handler is wired to its method, path and role guard in
 * routes/AdvisingSchedulesRoutes.js, mounted at /api/advisingSchedules.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const SchedulingPreference = require("../models/SchedulingPreference");
const ScheduleActivityHistory = require("../models/ScheduleActivityHistory");
const ScheduleReadService = require("../services/ScheduleReadService");
const ScheduleViewService = require("../services/ScheduleViewService");
const AdvisingScheduleService = require("../services/AdvisingScheduleService");
const ScheduleValidationService = require("../services/ScheduleValidationService");
const PdfService = require("../services/PdfService");
const WorkflowStatusService = require("../services/WorkflowStatusService");
const NotificationService = require("../services/NotificationService");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// GET /api/advisingSchedules/:studentId — req 31,54 — Current draft/ready/processed schedule.
// Optional query: ?academicTermId=<id> (defaults to the current term, WorkflowStatusService.getCurrentTerm).
async function getSchedule(req, res) {
  const data = await ScheduleViewService.getWeeklySchedule({
    viewer: req.user,
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
    kind: "advising",
  });
  res.status(200).json({ success: true, data, error: null });
}

// POST /api/advisingSchedules/:studentId — req 62 — Open a new draft, showing any submitted SchedulingPreference.
async function createDraft(req, res) {
  const { studentId } = req.params;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)) {
    fail(400, "Invalid studentId");
  }

  const student = await User.findById(studentId)
    .select("_id fullName studentId role major currentSemester academicStanding assignedAdvisor")
    .lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  AdvisingScheduleService.assertCanEdit(req.user, student); // an Advisor opens only their own students' drafts

  let term;
  if (req.body?.academicTermId !== undefined) {
    const academicTermId = req.body.academicTermId;
    if (typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
      fail(400, "Invalid academicTermId");
    }
    term = await AcademicTerm.findById(academicTermId).select("year season termStart advisingDeadline").lean();
    if (!term) fail(404, "Academic term not found");
  } else {
    term = await WorkflowStatusService.getCurrentTerm();
    if (!term) fail(404, "No academic term is available");
  }

  const matches = await AdvisingStudentSchedule.find({ student: student._id, academicTerm: term._id })
    .select("student academicTerm status courses bachelorProject readyForReviewAt processedAt version createdAt updatedAt")
    .limit(2)
    .lean();
  if (matches.length > 1) {
    fail(409, "Multiple schedules exist for this student and term; resolve them before opening a draft");
  }

  let schedule = matches[0] || null;
  let created = false;
  if (!schedule) {
    schedule = await AdvisingStudentSchedule.create({
      student: student._id,
      academicTerm: term._id,
      status: "Draft",
      courses: [],
      bachelorProject: { included: false },
    });
    schedule = schedule.toObject();
    created = true;
  } else if (schedule.status === "Not Started") {
    schedule = await AdvisingStudentSchedule.findOneAndUpdate(
      { _id: schedule._id, status: "Not Started" },
      { $set: { status: "Draft" } },
      { new: true, runValidators: true }
    ).lean();
    if (!schedule) fail(409, "The schedule changed while the draft was being opened; retry the request");
  } else if (!["Draft", "Reopened"].includes(schedule.status)) {
    fail(409, `A draft cannot be opened while the schedule is ${schedule.status}`);
  }

  const preferences = await SchedulingPreference.find({ student: student._id, academicTerm: term._id })
    .select("preferredDays avoidedDays preferredTimeRanges avoidedTimeRanges preferredGroups desiredDaysOff note createdAt updatedAt")
    .limit(2)
    .lean();
  if (preferences.length > 1) {
    fail(409, "Multiple scheduling preferences exist for this student and term; resolve them before continuing");
  }

  res.status(created ? 201 : 200).json({
    success: true,
    data: {
      student: {
        _id: student._id,
        fullName: student.fullName,
        studentId: student.studentId,
        major: student.major,
        currentSemester: student.currentSemester,
        academicStanding: student.academicStanding,
      },
      academicTerm: term,
      schedule,
      schedulingPreference: preferences[0] || null,
    },
    error: null,
  });
}

// GET /api/advisingSchedules/:studentId/eligible-courses — req 70 — Published courses for the draft term that match the student's major, semester and passed prerequisites.
async function listEligibleCourses(req, res) {
  const data = await AdvisingScheduleService.listEligibleCourses({
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
  });
  res.status(200).json({ success: true, data, error: null });
}

// GET /api/advisingSchedules/:studentId/courses/:courseId/slots — req 75 — The lecture, tutorial and lab groups a draft course can be given, with remaining seats.
// Optional query: ?academicTermId=<id> (otherwise the student's only editable draft).
// 200 -> { student, academicTerm, course, offering, isMandatory, assignedSlotIds,
//          groups: [{ type, groupNumber, lectureGroup, sessions: [{ slotId, day, startTime, endTime, room, maxCapacity, assignedCount, remainingCapacity }],
//                     remainingCapacity, isFull, isAssigned, clashes: [{ courseId, courseCode, type, groupNumber, day, startTime, endTime }] }] }
// Only groups open to the student's major and semester (and the tutorials/labs of those lecture groups); full ones are listed with isFull.
// 400 -> invalid ids. 404 -> no draft, or the course is not in it.
async function listCourseSlots(req, res) {
  const data = await AdvisingScheduleService.listCourseSlots({
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
    courseId: req.params.courseId,
  });
  res.status(200).json({ success: true, data, error: null });
}

// GET /api/advisingSchedules/:studentId/credit-hours — req 73 — Credit-hour totals for the selected editable draft.
async function getCreditHoursSummary(req, res) {
  const data = await AdvisingScheduleService.getCreditHoursSummary({
    studentId: req.params.studentId,
    academicTermId: req.query.academicTermId,
  });
  res.status(200).json({ success: true, data, error: null });
}

// PATCH /api/advisingSchedules/:studentId/courses — req 63,71,72 — Add/remove mandatory or non-mandatory courses.
async function editDraftCourses(req, res) {
  let schedule;
  if (req.body?.action === "selectMandatory") {
    schedule = await AdvisingScheduleService.selectMandatoryCourses({
      user: req.user,
      studentId: req.params.studentId,
      academicTermId: req.body.academicTermId,
      courseIds: req.body.courseIds,
    });
  } else if (req.body?.action === "addNonMandatory") {
    schedule = await AdvisingScheduleService.addNonMandatoryCourse({
      user: req.user,
      studentId: req.params.studentId,
      academicTermId: req.body.academicTermId,
      courseId: req.body.courseId,
    });
  } else if (req.body?.action === "removeNonMandatory") {
    schedule = await AdvisingScheduleService.removeNonMandatoryCourse({
      user: req.user,
      studentId: req.params.studentId,
      academicTermId: req.body.academicTermId,
      courseId: req.body.courseId,
    });
  } else {
    fail(400, "action must be selectMandatory, addNonMandatory or removeNonMandatory");
  }

  await schedule.populate({ path: "courses.course", select: "courseCode courseName creditHours" });
  await schedule.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.status(200).json({ success: true, data: schedule, error: null });
}

// PATCH /api/advisingSchedules/:studentId/slots — req 75,76,77,78 — Assign/change/remove a lecture/tutorial/lab slot; atomic capacity update.
// Body: { action: "assign", courseId, type: "Lecture" | "Tutorial" | "Lab", groupNumber, academicTermId? } — req 76: gives
//   the course every session of one group (one of the groups GET /courses/:courseId/slots lists, req 75) and takes
//   their seats atomically. A tutorial or lab must belong to the assigned lecture group, so assign the lecture first.
// Body: { action: "change", courseId, type, groupNumber, academicTermId? } — req 77: replaces the course's assigned
//   group of that type with groupNumber (same rules as assign); the old seats are given back and the new ones taken
//   in one batch. A lecture group can't change while a tutorial or lab of it is assigned.
// Body: { action: "remove", courseId, slotId, academicTermId? } — req 78: removes one assigned slot from a draft
//   course and gives its seat back; the course stays in the draft.
// 200 -> the draft (same shape as PATCH /courses). 400 -> bad action, ids, type or groupNumber, or a group not open
// to the student. 403 -> not this student's advisor. 404 -> no draft, or the course, group or slot is not there.
// 409 -> the draft is not editable, the course already has that type (assign) or none yet / the same group (change),
// a lecture group is needed first or still has tutorials/labs (change), the group overlaps another assigned session
// or is full, a pending slot-change request is about the old slot (change, remove), or the draft changed meanwhile.
async function assignOrChangeSlots(req, res) {
  let schedule;
  if (req.body?.action === "assign" || req.body?.action === "change") {
    const act = req.body.action === "assign" ? AdvisingScheduleService.assignSlot : AdvisingScheduleService.changeSlot;
    schedule = await act({
      user: req.user,
      studentId: req.params.studentId,
      academicTermId: req.body.academicTermId,
      courseId: req.body.courseId,
      type: req.body.type,
      groupNumber: req.body.groupNumber,
    });
  } else if (req.body?.action === "remove") {
    schedule = await AdvisingScheduleService.removeSlot({
      user: req.user,
      studentId: req.params.studentId,
      academicTermId: req.body.academicTermId,
      courseId: req.body.courseId,
      slotId: req.body.slotId,
    });
  } else {
    fail(400, "action must be assign, change or remove");
  }

  await schedule.populate({ path: "courses.course", select: "courseCode courseName creditHours" });
  await schedule.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.status(200).json({ success: true, data: schedule, error: null });
}

// POST /api/advisingSchedules/:studentId/save-draft — req 74 — Persist an incomplete draft.
async function saveDraft(req, res) {
  const schedule = await AdvisingScheduleService.saveDraft({
    user: req.user,
    studentId: req.params.studentId,
    academicTermId: req.body?.academicTermId,
  });
  await schedule.populate({ path: "courses.course", select: "courseCode courseName creditHours" });
  await schedule.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.status(200).json({ success: true, data: schedule, error: null });
}

// GET /api/advisingSchedules/:studentId/validation-issues — req 79 — Computed on read — never stored (missing courses, clashes, capacity, credit-hour limits).
async function getValidationIssues(req, res) {
  const student = await AdvisingScheduleService.readStudent(req.params.studentId);
  const { term, schedule } = await AdvisingScheduleService.readSelectedDraft(student, req.query.academicTermId);
  const validation = await ScheduleValidationService.validate({ student, term, schedule });
  res.status(200).json({
    success: true,
    data: {
      student: { _id: student._id, fullName: student.fullName, studentId: student.studentId },
      academicTerm: { _id: term._id, year: term.year, season: term.season },
      scheduleId: schedule._id,
      status: schedule.status,
      ...validation,
    },
    error: null,
  });
}

// POST /api/advisingSchedules/:studentId/ready-for-review — req 80 — Only when complete + valid.
async function markReadyForReview(req, res) {
  const student = await AdvisingScheduleService.readStudent(req.params.studentId);
  AdvisingScheduleService.assertCanEdit(req.user, student); // an Advisor acts only on their own students' drafts
  const { term, schedule } = await AdvisingScheduleService.readSelectedDraft(
    student,
    req.body?.academicTermId ?? req.query.academicTermId
  );
  const validation = await ScheduleValidationService.validate({ student, term, schedule });
  if (!validation.isValid) {
    res.status(409).json({
      success: false,
      data: { scheduleId: schedule._id, validation },
      error: "The schedule has blocking validation issues and cannot be marked Ready for Student Review",
    });
    return;
  }

  const readyAt = new Date();
  const updated = await AdvisingStudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: schedule.status, updatedAt: schedule.updatedAt },
    { $set: { status: "Ready for Student Review", readyForReviewAt: readyAt } },
    { new: true, runValidators: true }
  );
  if (!updated) fail(409, "The draft changed during validation; reload it and try again");
  await NotificationService.notifyScheduleReadyForReview(student, term); // req 117
  await updated.populate({ path: "courses.course", select: "courseCode courseName creditHours" });
  await updated.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.status(200).json({
    success: true,
    data: { schedule: updated, readyForReviewAt: readyAt, validation },
    error: null,
  });
}

// req 81: stored statuses that are past the student's review. Draft and Reopened must be marked Ready first (req 80).
const PROCESSABLE_STATUSES = [
  "Ready for Student Review", "Change Request Pending", "Pending Approval",
  "Awaiting Payment Choice", "Deferred to Next Installment", "Ready to Process",
];
// req 81: computed workflow statuses (WorkflowStatusService) that still wait for someone. Ready for Student Review
// (no extra hours), Deferred to Next Installment (the student chose to defer) and Ready to Process (paid) can be processed.
const PROCESS_BLOCKED_BY = {
  "Change Request Pending": "A slot-change request is still Pending; answer it before processing (req 48)",
  "Pending Approval": "An extra-hours request still waits for the Coordinator's decision (req 87)",
  "Awaiting Payment Choice": "The student has not chosen to pay or defer the approved extra hours yet",
};

// POST /api/advisingSchedules/:studentId/process — req 81 — Finalize; blocked while a slot-change request is Pending. Writes a ScheduleActivityHistory entry.
// Body (optional): { academicTermId } (default: the current term). The student's own Advisor or the Coordinator.
// Processing finalizes the schedule: its status becomes Processed (processedAt is set), a ScheduleActivityHistory
// entry records who did it and the schedule's version, and the student is notified that it can be downloaded (req 49).
// After this the student can no longer ask for a slot change (req 40 only accepts a schedule under review).
// 200 -> { schedule, processedAt, validation }. 400 -> bad ids. 403 -> not this student's advisor. 404 -> no schedule.
// 409 -> not past review yet (Draft/Reopened) or already Processed; a slot-change request, extra-hours decision or
// payment choice still pending; blocking validation issues (data: { scheduleId, validation }, as req 80); or the
// schedule changed meanwhile.
async function processSchedule(req, res) {
  const student = await AdvisingScheduleService.readStudent(req.params.studentId);
  AdvisingScheduleService.assertCanEdit(req.user, student); // an Advisor processes only their own students' schedules
  const term = await AdvisingScheduleService.readTerm(req.body?.academicTermId ?? req.query.academicTermId);

  const schedules = await AdvisingStudentSchedule.find({ student: student._id, academicTerm: term._id }).limit(2).lean();
  if (schedules.length > 1) fail(409, "Multiple schedules exist for this student and term; resolve them before processing");
  const schedule = schedules[0];
  if (!schedule) fail(404, "No advising schedule exists for this student in that term");
  if (schedule.status === "Processed") fail(409, "The schedule is already Processed");
  if (!PROCESSABLE_STATUSES.includes(schedule.status)) {
    fail(409, `The schedule is ${schedule.status}; mark it Ready for Student Review first (req 80)`);
  }

  const workflow = await WorkflowStatusService.computeForStudents([student], { academicTermId: term._id });
  const blockedBy = PROCESS_BLOCKED_BY[workflow.get(String(student._id))?.status];
  if (blockedBy) fail(409, blockedBy);

  const validation = await ScheduleValidationService.validate({ student, term, schedule });
  if (!validation.isValid) {
    res.status(409).json({
      success: false,
      data: { scheduleId: schedule._id, validation },
      error: "The schedule has blocking validation issues and cannot be processed",
    });
    return;
  }

  const processedAt = new Date();
  const updated = await AdvisingStudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: schedule.status, updatedAt: schedule.updatedAt },
    { $set: { status: "Processed", processedAt } },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) fail(409, "The schedule changed while it was being processed; reload it and try again");

  await ScheduleActivityHistory.create({
    student: student._id,
    action: "Processed",
    scheduleVersion: updated.version,
    performedBy: req.user._id,
    date: processedAt,
  });
  await NotificationService.notifyScheduleProcessed(student, term); // the student can now download it (req 49)
  await updated.populate({ path: "courses.course", select: "courseCode courseName creditHours" });
  await updated.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.status(200).json({ success: true, data: { schedule: updated, processedAt, validation }, error: null });
}

const REOPEN_REASON_MAX = 1000; // the same limit as the request response notes (RequestReviewService)

// POST /api/advisingSchedules/:studentId/reopen — req 82 — Requires a reason; bumps `version`; writes a ScheduleActivityHistory entry.
// Body: { reason (required, up to 1000 characters), academicTermId? (default: the current term) }.
// The student's own Advisor or the Coordinator. Only a Processed schedule can be reopened. As the requirement says, it
// returns to Draft (so every draft action, req 63-78, works on it) and its version goes up by one; its courses, slots and
// seats stay as they are. A ScheduleActivityHistory entry records the new version, who reopened it and why (the stored
// status itself no longer shows it was reopened, so the history is that record), and the student is
// notified with the reason. The student can't see the schedule (req 31, 49) until it is marked Ready for Student Review
// again (req 80); it is then processed again (req 81).
// 200 -> { schedule, version, reopenedAt }. 400 -> bad ids or no reason. 403 -> not this student's advisor.
// 404 -> no schedule in that term. 409 -> the schedule is not Processed, or it changed meanwhile.
async function reopenSchedule(req, res) {
  const raw = req.body?.reason;
  const reason = typeof raw === "string" ? raw.trim() : "";
  if (!reason) fail(400, "A reason is required to reopen a processed schedule");
  if (reason.length > REOPEN_REASON_MAX) fail(400, `The reason must be at most ${REOPEN_REASON_MAX} characters`);

  const student = await AdvisingScheduleService.readStudent(req.params.studentId);
  AdvisingScheduleService.assertCanEdit(req.user, student); // an Advisor reopens only their own students' schedules
  const term = await AdvisingScheduleService.readTerm(req.body?.academicTermId ?? req.query.academicTermId);

  const schedules = await AdvisingStudentSchedule.find({ student: student._id, academicTerm: term._id }).limit(2).lean();
  if (schedules.length > 1) fail(409, "Multiple schedules exist for this student and term; resolve them before reopening");
  const schedule = schedules[0];
  if (!schedule) fail(404, "No advising schedule exists for this student in that term");
  if (schedule.status !== "Processed") fail(409, `Only a Processed schedule can be reopened; this one is ${schedule.status}`);

  const reopenedAt = new Date();
  const updated = await AdvisingStudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: "Processed", updatedAt: schedule.updatedAt },
    { $set: { status: "Draft" }, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) fail(409, "The schedule changed while it was being reopened; reload it and try again");

  await ScheduleActivityHistory.create({
    student: student._id,
    action: "Reopened",
    scheduleVersion: updated.version,
    performedBy: req.user._id,
    reopeningReason: reason,
    date: reopenedAt,
  });
  await NotificationService.notifyScheduleReopened(student, reason);
  await updated.populate({ path: "courses.course", select: "courseCode courseName creditHours" });
  await updated.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.status(200).json({ success: true, data: { schedule: updated, version: updated.version, reopenedAt }, error: null });
}

// GET /api/advisingSchedules/:studentId/download — req 49 — PDF export of the processed schedule.
async function downloadSchedule(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId) || typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
    throw Object.assign(new Error("Valid studentId and explicit academicTermId are required"), { statusCode: 400 });
  }
  if (req.user.role !== "AdvisingStudent" || String(req.user._id) !== studentId.toLowerCase()) {
    throw Object.assign(new Error("Only your own advising schedule may be downloaded"), { statusCode: 403 });
  }
  const { term, schedule } = await ScheduleReadService.readForTerm(req.user._id, academicTermId, req.user.role);
  const data = ScheduleReadService.exportData({ _id: req.user._id, fullName: req.user.fullName, studentId: req.user.studentId, role: req.user.role }, term, schedule);
  const pdf = await PdfService.buildSchedulePdf(data);
  res.type("application/pdf");
  res.attachment(`schedule-${req.user._id}-${term._id}.pdf`);
  res.send(pdf);
}

// Req 60: the existing frontend submits included/season and its selected draft term.
async function setBachelorProject(req, res) {
  const service = require("../services/BachelorProjectScheduleService");
  const schedule = await service.setBachelorProject({ user: req.user, studentId: req.params.studentId,
    academicTermId: req.body?.academicTermId, included: req.body?.included, season: req.body?.season });
  await schedule.populate({ path: "courses.course", select: "courseCode courseName creditHours courseType" });
  await schedule.populate({ path: "courses.offering", select: "publicationStatus academicTerm slots" });
  res.json({ success: true, data: schedule, error: null });
}

module.exports = {
  setBachelorProject,
  getSchedule,
  createDraft,
  listEligibleCourses,
  getCreditHoursSummary,
  listCourseSlots,
  editDraftCourses,
  assignOrChangeSlots,
  saveDraft,
  getValidationIssues,
  markReadyForReview,
  processSchedule,
  reopenSchedule,
  downloadSchedule,
};
