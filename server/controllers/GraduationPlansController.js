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

// The plan itself, as create (req 103) and update (req 104) both send it:
// { courseAssignments, exitExamCourse?, unfinished? } → 400 when malformed.
// `unfinished: true` (req 106) saves a plan that is not complete yet; without it the plan must be complete.
function readPlanBody(body) {
  const { courseAssignments, exitExamCourse, unfinished } = body || {};
  if (!Array.isArray(courseAssignments)) fail(400, "courseAssignments must be a list");
  if (courseAssignments.some((a) => !isId(a?.course) || !isId(a?.academicTerm))) {
    fail(400, "Every assignment needs a valid course id and academicTerm id");
  }
  if (exitExamCourse !== undefined && !isId(exitExamCourse)) fail(400, "exitExamCourse must be a valid course id");
  if (unfinished !== undefined && typeof unfinished !== "boolean") fail(400, "unfinished must be true or false");
  return { courseAssignments, exitExamCourse, unfinished: unfinished === true };
}

// The planning rules (GraduationPlanService): 409 when there is nothing to plan into, 400 listing every rule the plan
// breaks. An unfinished plan (req 106) skips only the "every course is placed" rules. Returns whether the plan is complete.
async function assertPlanFollowsRules(student, courseAssignments, exitExamCourse, unfinished) {
  const ctx = await GraduationPlanService.loadContext(student);
  if (ctx.terms.length === 0) fail(409, "No upcoming Winter, Spring or Summer term exists yet");
  const problems = GraduationPlanService.checkPlan(ctx, courseAssignments, exitExamCourse, { unfinished });
  if (problems.length) fail(400, problems.join(" "));
  return GraduationPlanService.isComplete(ctx, courseAssignments, exitExamCourse);
}

// POST /api/graduationPlans — req 103 — Assign every remaining course to a future term.
// req 106: with `unfinished: true` the plan may leave courses without a term; it is still saved as a private draft.
// The answer is the plan plus `complete` (computed, never stored): whether every remaining course is covered.
async function createPlan(req, res) {
  // 1. Shape of the body → 400
  const { courseAssignments, exitExamCourse, unfinished } = readPlanBody(req.body);
  const studentId = req.body.student;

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
  const complete = await assertPlanFollowsRules(student, courseAssignments, exitExamCourse, unfinished);

  // 5. Save as a private draft
  const plan = await GraduationPlan.create({
    student: student._id,
    createdBy: req.user._id,
    courseAssignments,
    exitExamCourse: exitExamCourse || undefined,
    status: "Draft",
  });
  res.status(201).json({ success: true, data: { ...plan.toObject(), complete }, error: null });
}

// The plan in req.params.id, when the signed-in Advisor may change it (req 104 update, req 105 delete): their own plan,
// still a draft. `action` ("update" / "delete") only words the refusals.
//   400 bad id · 404 no such plan, or someone else's draft (drafts are private, req 106, so it looks like it does not
//   exist) · 403 someone else's submitted or accepted plan · 409 their own plan, but no longer a draft.
async function findOwnDraft(req, action) {
  if (!isId(req.params.id)) fail(400, "A valid plan id is required");
  const plan = await GraduationPlan.findById(req.params.id).lean();
  const mine = plan && String(plan.createdBy) === String(req.user._id);
  if (!plan || (!mine && plan.status === "Draft")) fail(404, "Graduation plan not found");
  if (!mine) fail(403, `Only the Advisor who created a graduation plan can ${action} it`);
  if (plan.status !== "Draft") fail(409, `A submitted plan cannot be ${action}d`);
  return plan;
}

// GET /api/graduationPlans/draft/:studentId — req 104 — The signed-in Advisor's own draft plan for the student, or
// null when there is none, so the plan page can reopen it for editing. Another Advisor's draft is never returned (req 106):
// the filter is built from the signed-in user, never from the request.
async function getMyDraft(req, res) {
  if (!isId(req.params.studentId)) fail(400, "A valid student id is required");
  const draft = await GraduationPlan.findOne({ student: req.params.studentId, createdBy: req.user._id, status: "Draft" }).lean();
  res.json({ success: true, data: draft, error: null });
}

// PATCH /api/graduationPlans/:id — req 104 — Edit while still Draft.
// Body: { courseAssignments, exitExamCourse?, unfinished? }, the whole plan again: an omitted exitExamCourse clears it.
// The student cannot change. The same rules as create apply (GraduationPlanService); without `unfinished: true` the
// plan must be complete (req 106), which is how a draft is finished. The answer is the plan plus `complete`.
async function updatePlan(req, res) {
  const plan = await findOwnDraft(req, "update");

  const { courseAssignments, exitExamCourse, unfinished } = readPlanBody(req.body);
  if (req.body.student !== undefined && String(req.body.student) !== String(plan.student)) {
    fail(400, "The student of a graduation plan cannot be changed");
  }
  const student = await ExitExamService.findAdvisingStudent(String(plan.student));
  const complete = await assertPlanFollowsRules(student, courseAssignments, exitExamCourse, unfinished);

  // Only a plan that is still a draft: a submit (req 107) that lands in between must not be overwritten.
  const updated = await GraduationPlan.findOneAndUpdate(
    { _id: plan._id, createdBy: req.user._id, status: "Draft" },
    exitExamCourse ? { $set: { courseAssignments, exitExamCourse } } : { $set: { courseAssignments }, $unset: { exitExamCourse: 1 } },
    { new: true, runValidators: true }
  ).lean();
  if (!updated) fail(409, "A submitted plan cannot be updated");
  res.json({ success: true, data: { ...updated, complete }, error: null });
}

// DELETE /api/graduationPlans/:id — req 105 — Delete while still Draft.
// Only the Advisor who created it, and only while it is a draft. A hard delete: the status list has no "Deleted", and a
// draft is private, so nobody else has seen it. Answers { id } of the deleted plan.
async function deletePlan(req, res) {
  const plan = await findOwnDraft(req, "delete");
  // Only a plan that is still a draft: a submit (req 107) that lands in between must not be deleted.
  const result = await GraduationPlan.deleteOne({ _id: plan._id, createdBy: req.user._id, status: "Draft" });
  if (result.deletedCount === 0) fail(409, "A submitted plan cannot be deleted");
  res.json({ success: true, data: { id: plan._id }, error: null });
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
  getMyDraft,
  updatePlan,
  deletePlan,
  submitPlan,
  listPlans,
  decidePlan,
  getMyAcceptedPlan,
};
