/**
 * controllers/GraduationPlansController.js
 *
 * Request handlers for the `graduationPlans` resource: Advisor-authored
 * graduation plans + Coordinator acceptance (req 103-114). Each handler is
 * wired to its method, path and role guard in
 * routes/GraduationPlansRoutes.js, mounted at /api/graduationPlans.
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
const Course = require("../models/Course");
const AcademicTerm = require("../models/AcademicTerm");
const GraduationPlan = require("../models/GraduationPlan");
const GraduationPlanBuildService = require("../services/GraduationPlanBuildService");
const CreditHoursService = require("../services/CreditHoursService");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// The advising student a plan is for; only their assigned advisor may build one (req 103).
async function plannableStudent(req, rawId) {
  if (typeof rawId !== "string" || !mongoose.isObjectIdOrHexString(rawId)) fail(400, "A valid student id is required");
  const student = await User.findById(rawId)
    .select("fullName studentId gucEmail role major currentSemester gpa academicStanding assignedAdvisor")
    .lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  if (!["CS", "DMET"].includes(student.major)) fail(409, "The student has no CS or DMET major yet, so there is no curriculum to plan");
  return { student, isAssigned: String(student.assignedAdvisor || "") === String(req.user._id) };
}

// Plans of the student this advisor may see: their own (drafts included) and anyone's submitted or accepted plan.
// Another advisor's draft stays private (req 106).
async function visiblePlans(req, studentId) {
  const plans = await GraduationPlan.find({ student: studentId })
    .populate({ path: "createdBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "courseAssignments.course", model: Course, select: "courseCode courseName creditHours" })
    .populate({ path: "courseAssignments.academicTerm", model: AcademicTerm, select: "year season termStart" })
    .populate({ path: "exitExamCourse", model: Course, select: "courseCode courseName creditHours" })
    .sort({ createdAt: -1 })
    .lean();
  return plans.filter((p) => p.status !== "Draft" || String(p.createdBy?._id) === String(req.user._id));
}

function describePlan(plan) {
  const groups = new Map();
  for (const a of plan.courseAssignments || []) {
    const term = a.academicTerm;
    const key = term ? String(term._id) : "none";
    if (!groups.has(key)) {
      groups.set(key, {
        term: term ? { id: term._id, label: `${term.season} ${term.year}`, rank: GraduationPlanBuildService.termRank(term) } : null,
        courses: [],
        hours: 0,
      });
    }
    const group = groups.get(key);
    if (a.course) {
      group.courses.push({ id: a.course._id, courseCode: a.course.courseCode, courseName: a.course.courseName, creditHours: a.course.creditHours ?? 0 });
      group.hours += a.course.creditHours ?? 0;
    }
  }
  const byTerm = [...groups.values()].sort((a, b) => (a.term?.rank ?? Infinity) - (b.term?.rank ?? Infinity));
  return {
    id: plan._id,
    status: plan.status,
    createdBy: plan.createdBy?._id ? { id: plan.createdBy._id, fullName: plan.createdBy.fullName, gucEmail: plan.createdBy.gucEmail } : null,
    createdAt: plan.createdAt,
    submittedAt: plan.submittedAt || null,
    exitExamCourse: plan.exitExamCourse?._id
      ? { id: plan.exitExamCourse._id, courseCode: plan.exitExamCourse.courseCode, courseName: plan.exitExamCourse.courseName }
      : null,
    byTerm,
    courseCount: byTerm.reduce((n, g) => n + g.courses.length, 0),
    totalHours: byTerm.reduce((n, g) => n + g.hours, 0),
  };
}

// Why this advisor can't start a new plan for the student now, or null.
function blockedReason(req, isAssigned, plans) {
  if (!isAssigned) return "Only the student's assigned advisor can create a graduation plan.";
  const open = plans.find((p) => p.status === "Submitted" || p.status === "Accepted");
  if (open) return `The student already has ${open.status === "Accepted" ? "an accepted" : "a submitted"} graduation plan.`;
  if (plans.some((p) => p.status === "Draft" && String(p.createdBy?._id) === String(req.user._id))) {
    return "You already have a draft plan for this student. Update that draft instead of starting another.";
  }
  return null;
}

// GET /api/graduationPlans/builder/:studentId — req 103 — What the Advisor needs to build a plan: the plan terms
// with their credit-hour limits, every remaining course with its status, seasons and prerequisites, the electives
// that may be added, the approved exit exam, and the plans this Advisor can already see.
async function getPlanBuilder(req, res) {
  const { student, isAssigned } = await plannableStudent(req, req.params.studentId);
  const ctx = await GraduationPlanBuildService.loadContext(student);
  const plans = await visiblePlans(req, student._id);
  const view = (id) => ({ ...ctx.courses[id], status: ctx.statusOf(id) });
  const reason = blockedReason(req, isAssigned, plans) || (ctx.terms.length === 0 ? "No Winter, Spring or Summer term after the current term exists yet." : null);
  res.json({
    success: true,
    data: {
      student: {
        id: student._id,
        fullName: student.fullName,
        studentId: student.studentId || null,
        major: student.major,
        currentSemester: student.currentSemester ?? null,
        gpa: student.gpa ?? null,
        onProbation: CreditHoursService.isOnProbation(student),
      },
      currentTerm: ctx.current ? { id: ctx.current._id, label: GraduationPlanBuildService.termLabel(ctx.current) } : null,
      terms: ctx.terms,
      remainingCourses: ctx.remainingIds.map(view),
      electives: ctx.electiveIds.map(view),
      // Every course a remaining course can name as a prerequisite, so the page can name it and know if it is met.
      courseIndex: Object.fromEntries(Object.values(ctx.courses).map((c) => [c.id, { courseCode: c.courseCode, status: ctx.statusOf(c.id) }])),
      passedIds: ctx.passedIds,
      inProgressIds: ctx.inProgressIds,
      exitExamCourseId: ctx.exitExamCourseId,
      plans: plans.map(describePlan),
      canCreate: reason === null,
      blockedReason: reason,
    },
    error: null,
  });
}

// POST /api/graduationPlans — req 103 — Assign every remaining course to a future term.
// Body: { student, assignments: [{ course, academicTerm }] }. Saved as a Draft (submitting is req 107).
async function createPlan(req, res) {
  const { student, isAssigned } = await plannableStudent(req, req.body?.student);
  const raw = req.body?.assignments;
  if (!Array.isArray(raw) || raw.length === 0) fail(400, "Assign the remaining courses to terms first");
  const assignments = raw.map((a) => {
    const course = a?.course;
    const academicTerm = a?.academicTerm;
    if (typeof course !== "string" || !mongoose.isObjectIdOrHexString(course) || typeof academicTerm !== "string" || !mongoose.isObjectIdOrHexString(academicTerm)) {
      fail(400, "Every assignment needs a valid course id and academicTerm id");
    }
    return { course, academicTerm };
  });

  const plans = await visiblePlans(req, student._id);
  const reason = blockedReason(req, isAssigned, plans);
  if (reason) fail(isAssigned ? 409 : 403, reason);

  const ctx = await GraduationPlanBuildService.loadContext(student);
  if (ctx.terms.length === 0) fail(409, "No Winter, Spring or Summer term after the current term exists yet");
  const result = GraduationPlanBuildService.checkPlan(ctx, assignments);
  if (result.problems.length > 0) fail(400, `The plan breaks ${result.problems.length === 1 ? "a rule" : `${result.problems.length} rules`}: ${result.problems.join(" ")}`);

  const created = await GraduationPlan.create({
    student: student._id,
    createdBy: req.user._id,
    courseAssignments: assignments,
    exitExamCourse: result.usesExitExam ? ctx.exitExamCourseId : undefined,
    status: "Draft",
  });
  const [saved] = (await visiblePlans(req, student._id)).filter((p) => String(p._id) === String(created._id));
  res.status(201).json({ success: true, data: describePlan(saved), error: null });
}

// PATCH /api/graduationPlans/:id — req 104 — Edit while still Draft.
async function updatePlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/graduationPlans/:id — req 105 — Delete while still Draft.
async function deletePlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/graduationPlans/:id/submit — req 107 — Only when every course is assigned (or the one exception has an approved exit exam).
async function submitPlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/graduationPlans — req 110,111,112 — Advisor sees own; Coordinator sees all submitted; drafts stay private to their creator.
async function listPlans(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/graduationPlans/:id/decide — req 113 — Accept, or reject — rejection resets status straight back to Draft, no persisted Rejected state.
async function decidePlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/graduationPlans/mine — req 114 — Student's own accepted plan.
async function getMyAcceptedPlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getPlanBuilder,
  createPlan,
  updatePlan,
  deletePlan,
  submitPlan,
  listPlans,
  decidePlan,
  getMyAcceptedPlan,
};
