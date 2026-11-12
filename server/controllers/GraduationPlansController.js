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
const GraduationPlan = require("../models/GraduationPlan");
const ExitExamService = require("../services/ExitExamService");
const GraduationPlanService = require("../services/GraduationPlanService");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}
const isId = (v) => typeof v === "string" && mongoose.isObjectIdOrHexString(v);

// POST /api/graduationPlans — req 103 — Assign every remaining course to a future term.
async function createPlan(req, res) {
  const { student: studentId, courseAssignments, exitExamCourse } = req.body || {};

  // 1. Shape of the body → 400
  if (!Array.isArray(courseAssignments)) fail(400, "courseAssignments must be a list");
  if (courseAssignments.some((a) => !isId(a?.course) || !isId(a?.academicTerm))) {
    fail(400, "Every assignment needs a valid course id and academicTerm id");
  }
  if (exitExamCourse !== undefined && !isId(exitExamCourse)) fail(400, "exitExamCourse must be a valid course id");

  // 2. The student (404 / 400 handled inside) and ownership → 403
  const student = await ExitExamService.findAdvisingStudent(studentId);
  if (String(student.assignedAdvisor?._id || "") !== String(req.user._id)) {
    fail(403, "Only the student's assigned advisor can create a graduation plan");
  }

  // 3. One plan at a time → 409
  const existing = await GraduationPlan.findOne({
    student: student._id,
    $or: [{ status: { $in: ["Submitted", "Accepted"] } }, { status: "Draft", createdBy: req.user._id }],
  }).lean();
  if (existing) {
    fail(409, existing.status === "Draft"
      ? "You already have a draft plan for this student. Update it instead (req 104)."
      : `The student already has a ${existing.status.toLowerCase()} graduation plan.`);
  }

  // 4. The rules → 409 when there's nothing to plan into, 400 when the plan breaks a rule
  const ctx = await GraduationPlanService.loadContext(student);
  if (ctx.terms.length === 0) fail(409, "No upcoming Winter, Spring or Summer term exists yet");
  const problems = GraduationPlanService.checkPlan(ctx, courseAssignments, exitExamCourse);
  if (problems.length) fail(400, problems.join(" "));

  // 5. Save as a private draft
  const plan = await GraduationPlan.create({
    student: student._id,
    createdBy: req.user._id,
    courseAssignments,
    exitExamCourse: exitExamCourse || undefined,
    status: "Draft",
  });
  res.status(201).json({ success: true, data: plan, error: null });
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
  createPlan,
  updatePlan,
  deletePlan,
  submitPlan,
  listPlans,
  decidePlan,
  getMyAcceptedPlan,
};
