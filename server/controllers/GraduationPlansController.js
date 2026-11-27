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
const User = require("../models/User");
const ExitExamService = require("../services/ExitExamService");
const GraduationPlanService = require("../services/GraduationPlanService");
const NotificationService = require("../services/NotificationService");
const Review = require("../services/RequestReviewService");
const PlanView = require("../services/GraduationPlanViewService");

const ADVISOR_STATUSES = ["Draft", "Submitted", "Accepted"];
const COORDINATOR_STATUSES = ["Submitted", "Accepted"]; // a private draft is never shown to a Coordinator (req 106, 110, 111)
const DECISIONS = ["Accepted", "Rejected"];

const NO_TERMS = "No upcoming Winter, Spring or Summer term exists yet";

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
  if (ctx.terms.length === 0) fail(409, NO_TERMS);
  const problems = GraduationPlanService.checkPlan(ctx, courseAssignments, exitExamCourse, { unfinished });
  if (problems.length) fail(400, problems.join(" "));
  return GraduationPlanService.isComplete(ctx, courseAssignments, exitExamCourse);
}

const isAssignedAdvisor = (student, user) =>
  user.role === "Advisor" && String(student.assignedAdvisor?._id || "") === String(user._id);

// Why `user` cannot start a new plan for this advising student: { statusCode, message }, or null. createPlan and the
// status endpoint share it, so the page can never offer a create that the server then refuses for one of these.
// `current` is the student's Submitted or Accepted plan; `ownDraft` the caller's own draft.
// Team rule: a graduation plan is for students near graduation, so only from semester 9 on. A plan has to fit every
// remaining course within about a year (acceptance confirms that), which a student below semester 9 cannot do.
const MIN_PLAN_SEMESTER = 9;
function semesterBlocker(student) {
  const semester = student.currentSemester;
  if (!Number.isInteger(semester)) {
    return { statusCode: 409, message: "The student's current semester is not recorded, so a graduation plan cannot be made yet" };
  }
  if (semester < MIN_PLAN_SEMESTER) {
    return {
      statusCode: 409,
      message: `Graduation plans are for students in semester ${MIN_PLAN_SEMESTER} or later; this student is in semester ${semester}`,
    };
  }
  return null;
}

function creationBlocker(student, user, { current, ownDraft }) {
  if (!isAssignedAdvisor(student, user)) {
    return { statusCode: 403, message: "Only the student's assigned advisor can create a graduation plan" };
  }
  const tooEarly = semesterBlocker(student);
  if (tooEarly) return tooEarly;
  if (current) return { statusCode: 409, message: `The student already has a ${current.status.toLowerCase()} graduation plan.` };
  if (ownDraft) return { statusCode: 409, message: "You already have a draft plan for this student. Update it instead (req 104)." };
  return null;
}

// The student's plans that decide what the caller can do: the live one (anyone's Submitted or Accepted) and the
// caller's own draft. Another Advisor's draft is never read (req 106).
async function livePlanAndOwnDraft(studentId, user) {
  const [current, ownDraft] = await Promise.all([
    GraduationPlan.findOne({ student: studentId, status: { $in: ["Submitted", "Accepted"] } })
      .select("status createdBy submittedAt respondedAt")
      .populate({ path: "createdBy", model: User, select: "fullName" })
      .sort({ submittedAt: -1, _id: -1 })
      .lean(),
    user.role === "Advisor"
      ? GraduationPlan.findOne({ student: studentId, createdBy: user._id, status: "Draft" }).select("responseNote respondedAt").lean()
      : null,
  ]);
  return { current, ownDraft };
}

// GET /api/graduationPlans/status/:studentId — req 103-107 — Where the student's graduation plan stands, for the
// student's Graduation tab, so the Advisor learns it before a Save is refused.
// { current: { _id, status, createdBy: { _id, fullName }, submittedAt, respondedAt } | null, ownDraftId,
//   returned: { responseNote, respondedAt } | null, isAssignedAdvisor, canCreate, reason }.
// current is only ever a Submitted or Accepted plan (any Advisor's, its status and author, not its courses), never
// somebody's draft. ownDraftId and returned are about the caller's own draft (null for a Coordinator); returned is the
// Coordinator's note when that draft came back rejected (req 113). reason says why canCreate is false, else null.
async function getPlanStatus(req, res) {
  const student = await ExitExamService.findAdvisingStudent(req.params.studentId);
  const { current, ownDraft } = await livePlanAndOwnDraft(student._id, req.user);

  let reason = creationBlocker(student, req.user, { current, ownDraft })?.message ?? null;
  // The two things createPlan would refuse later, while checking the plan itself.
  if (!reason && !["CS", "DMET"].includes(student.major)) reason = "The student's major is not established";
  if (!reason && (await ExitExamService.nextTerms()).length === 0) reason = NO_TERMS;

  res.json({
    success: true,
    data: {
      current: current
        ? {
            _id: current._id,
            status: current.status,
            createdBy: current.createdBy ? { _id: current.createdBy._id, fullName: current.createdBy.fullName } : null,
            submittedAt: current.submittedAt ?? null,
            respondedAt: current.respondedAt ?? null,
          }
        : null,
      ownDraftId: ownDraft?._id ?? null,
      // Only a rejection leaves an answer on a draft: submitting again clears it (submitPlan).
      returned: ownDraft?.respondedAt ? { responseNote: ownDraft.responseNote ?? "", respondedAt: ownDraft.respondedAt } : null,
      isAssignedAdvisor: isAssignedAdvisor(student, req.user),
      canCreate: reason === null,
      reason,
    },
    error: null,
  });
}

// POST /api/graduationPlans — req 103 — Assign every remaining course to a future term.
// req 106: with `unfinished: true` the plan may leave courses without a term; it is still saved as a private draft.
// The answer is the plan plus `complete` (computed, never stored): whether every remaining course is covered.
async function createPlan(req, res) {
  // 1. Shape of the body → 400
  const { courseAssignments, exitExamCourse, unfinished } = readPlanBody(req.body);
  const studentId = req.body.student;

  // 2. The student (404 / 400 handled inside)
  const student = await ExitExamService.findAdvisingStudent(studentId);

  // 3. Only the assigned advisor (403), and one plan at a time (409)
  const blocked = creationBlocker(student, req.user, await livePlanAndOwnDraft(student._id, req.user));
  if (blocked) fail(blocked.statusCode, blocked.message);

  // 4. The rules → 409 when there's nothing to plan into, 400 when the plan breaks a rule
  const complete = await assertPlanFollowsRules(student, courseAssignments, exitExamCourse, unfinished);

  // 5. Save as a private draft
  let plan;
  try {
    plan = await GraduationPlan.create({
      student: student._id,
      createdBy: req.user._id,
      courseAssignments,
      exitExamCourse: exitExamCourse || undefined,
      status: "Draft",
    });
  } catch (error) {
    // Two saves at the same moment (a double click): the one-draft-per-advisor index keeps only the first.
    if (error?.code === 11000) fail(409, "You already have a draft plan for this student. Update it instead (req 104).");
    throw error;
  }
  res.status(201).json({ success: true, data: { ...plan.toObject(), complete }, error: null });
}

// The plan in req.params.id, when the signed-in Advisor may change it (req 104 update, req 105 delete): their own plan,
// still a draft. `action` ("update" / "delete") only words the refusals.
//   400 bad id · 404 no such plan, or someone else's draft (drafts are private, req 106, so it looks like it does not
//   exist) · 403 someone else's submitted or accepted plan · 409 their own plan, but no longer a draft.
async function findOwnDraft(req, action, notDraftMessage = `A submitted plan cannot be ${action}d`) {
  if (!isId(req.params.id)) fail(400, "A valid plan id is required");
  const plan = await GraduationPlan.findById(req.params.id).lean();
  const mine = plan && String(plan.createdBy) === String(req.user._id);
  if (!plan || (!mine && plan.status === "Draft")) fail(404, "Graduation plan not found");
  if (!mine) fail(403, `Only the Advisor who created a graduation plan can ${action} it`);
  if (plan.status !== "Draft") fail(409, notDraftMessage);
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
// Only the Advisor who created it, and only while it is a draft. The saved plan is checked again, strictly (no
// `unfinished`), against the CURRENT data: a draft may be old, and terms, passed courses and exit-exam approvals can
// have changed since. A plan that was rejected (req 113) is a draft again and can be submitted again. Once submitted it
// is read-only: update and delete answer 409. The Coordinator is notified (req 120). Answers the plan plus `complete`.
async function submitPlan(req, res) {
  const plan = await findOwnDraft(req, "submit", "This graduation plan has already been submitted");

  const student = await ExitExamService.findAdvisingStudent(String(plan.student));
  const tooEarly = semesterBlocker(student);
  if (tooEarly) fail(tooEarly.statusCode, tooEarly.message);
  const live = await GraduationPlan.findOne({ student: plan.student, status: { $in: ["Submitted", "Accepted"] } }).lean();
  if (live) fail(409, `The student already has a ${live.status.toLowerCase()} graduation plan`);

  const courseAssignments = plan.courseAssignments.map((a) => ({ course: String(a.course), academicTerm: String(a.academicTerm) }));
  const exitExamCourse = plan.exitExamCourse ? String(plan.exitExamCourse) : undefined;
  await assertPlanFollowsRules(student, courseAssignments, exitExamCourse, false);

  // Only a plan that is still a draft: an update or delete that lands in between must not be overridden. An answer
  // from an earlier rejection is cleared, because the Coordinator has not answered this submission yet.
  const submitted = await GraduationPlan.findOneAndUpdate(
    { _id: plan._id, createdBy: req.user._id, status: "Draft" },
    { $set: { status: "Submitted", submittedAt: new Date() }, $unset: { responseNote: 1, respondedBy: 1, respondedAt: 1 } },
    { new: true }
  ).lean();
  if (!submitted) fail(409, "This graduation plan has already been submitted");

  await NotificationService.notifyGraduationPlanSubmitted(req.user.fullName, student.fullName); // req 120
  res.json({ success: true, data: { ...submitted, complete: true }, error: null });
}

// GET /api/graduationPlans — req 110,111,112 — Advisor sees own; Coordinator sees all submitted; drafts stay private to their creator.
// The privacy rule is GraduationPlanService.visibleTo, built from the session, never from the request:
//   Advisor      the plans they created, with their statuses (a draft, including one a Coordinator sent back, is theirs)
//   Coordinator  every Submitted or Accepted plan; a private draft is never returned, not even through a filter
// Query (all optional, combined with AND):
//   status                       Advisor: Draft | Submitted | Accepted · Coordinator: Submitted | Accepted (req 111)
//   advisor                      the creating Advisor's user id, Coordinator only (req 111)
//   submittedFrom, submittedTo   YYYY-MM-DD, Cairo calendar days, both inclusive, on the submission date (req 111)
//   search                       student ID or name; for the Coordinator also the Advisor's name or GUC email (req 112)
// Answers { plans, total, filtered }: total counts every plan the caller may see, filtered the ones that match.
async function listPlans(req, res) {
  const isCoordinator = req.user.role === "Coordinator";
  if (isCoordinator && Review.readText(req.query, "status") === "Draft") {
    fail(400, "Private drafts are visible only to the Advisor who created them");
  }
  const status = Review.readChoice(req.query, "status", isCoordinator ? COORDINATOR_STATUSES : ADVISOR_STATUSES);
  const advisor = Review.readObjectId(req.query, "advisor");
  if (advisor && !isCoordinator) fail(400, "Only a Coordinator can filter by Advisor");
  const submitted = Review.submittedRange(req.query);
  const search = Review.readText(req.query, "search");

  const scope = GraduationPlanService.visibleTo(req.user);
  const conditions = [scope];
  if (status) conditions.push({ status });
  if (advisor) conditions.push({ createdBy: new mongoose.Types.ObjectId(advisor) });
  if (submitted) conditions.push({ submittedAt: submitted });
  if (search) {
    const [studentIds, advisorIds] = await Promise.all([
      Review.matchingUserIds(search, ["AdvisingStudent"], ["studentId", "fullName"]),
      isCoordinator ? Review.matchingUserIds(search, ["Advisor"], ["fullName", "gucEmail"]) : [],
    ]);
    conditions.push({ $or: [{ student: { $in: studentIds } }, { createdBy: { $in: advisorIds } }] });
  }

  const [plans, total] = await Promise.all([
    PlanView.populatePlan(GraduationPlan.find({ $and: conditions }))
      .sort({ submittedAt: -1, updatedAt: -1, _id: -1 })
      .lean(),
    GraduationPlan.countDocuments(scope),
  ]);
  const rows = plans.map(PlanView.planRow);
  res.json({ success: true, data: { plans: rows, total, filtered: rows.length }, error: null });
}

// Why a submitted plan cannot be accepted right now, as sentences ([] = it can be). The plan is checked again,
// strictly, against TODAY's data with the same rules as submission (req 107): the next Winter, Spring and Summer
// terms may have moved on, a course may have been passed, an exit exam may have changed. Accepting confirms the
// student can finish within one year (req 113), and the plan terms are the next Winter, Spring and Summer only.
async function acceptanceProblems(plan) {
  if (!plan.student || plan.student.role !== "AdvisingStudent") return ["The plan's student is no longer an advising student."];
  let ctx;
  try {
    // The same student read submitPlan uses, so the rules see the same fields (probation, major, semester).
    const student = await ExitExamService.findAdvisingStudent(String(plan.student._id));
    ctx = await GraduationPlanService.loadContext(student);
  } catch (error) {
    if (error.statusCode) return [error.message];
    throw error;
  }
  if (ctx.terms.length === 0) return ["No upcoming Winter, Spring or Summer term exists, so the plan cannot be checked."];
  const assignments = (plan.courseAssignments || [])
    .filter((a) => a.course && a.academicTerm)
    .map((a) => ({ course: String(a.course._id), academicTerm: String(a.academicTerm._id) }));
  const missing = (plan.courseAssignments || []).length - assignments.length;
  const problems = GraduationPlanService.checkPlan(ctx, assignments, plan.exitExamCourse ? String(plan.exitExamCourse._id) : undefined);
  if (missing > 0) problems.unshift("The plan lists a course or term that no longer exists.");
  return problems;
}

// The plan in req.params.id, when the signed-in user may see it (visibleTo); anything else is 404, so a private
// draft looks like it does not exist.
async function findVisiblePlan(req) {
  if (!isId(req.params.id)) fail(400, "A valid plan id is required");
  const plan = await PlanView.populatePlan(
    GraduationPlan.findOne({ $and: [{ _id: req.params.id }, GraduationPlanService.visibleTo(req.user)] })
  ).lean();
  if (!plan) fail(404, "Graduation plan not found");
  return plan;
}

// GET /api/graduationPlans/:id — req 110, 113 — One plan with its courses grouped by term, the Advisor, and the
// Coordinator's answer. Advisor: only plans they created; Coordinator: only Submitted or Accepted plans.
// For a Submitted plan it adds acceptanceProblems: what would stop the Coordinator from accepting it (req 113).
async function getPlan(req, res) {
  const plan = await findVisiblePlan(req);
  const data = PlanView.describePlan(plan);
  data.acceptanceProblems = plan.status === "Submitted" ? await acceptanceProblems(plan) : [];
  res.json({ success: true, data, error: null });
}

// POST /api/graduationPlans/:id/decide — req 113 — Accept, or reject — rejection resets status straight back to Draft, no persisted Rejected state.
// Body: { decision: "Accepted" | "Rejected", responseNote } (the note is required). Only a Submitted plan, only once:
// the update is atomic, so a second Coordinator gets 409 with the status that stands.
//   Accepted: confirms the student can complete the remaining requirements within one year. Refused (409) while
//             acceptanceProblems() finds a reason, so an outdated plan is never accepted. The student can now see it (req 114).
//   Rejected: the plan goes back to its creating Advisor as a private Draft (submittedAt cleared, note kept) that can
//             be corrected (req 104) and resubmitted (req 107). The Coordinator and the student no longer see it.
// The student is notified of the decision (req 117).
async function decidePlan(req, res) {
  const { decision, responseNote } = Review.readDecision(req.body, DECISIONS);
  if (!isId(req.params.id)) fail(400, "A valid plan id is required");

  if (decision === "Accepted") {
    const plan = await PlanView.populatePlan(GraduationPlan.findOne({ _id: req.params.id, status: "Submitted" })).lean();
    if (plan) {
      const problems = await acceptanceProblems(plan);
      if (problems.length) fail(409, `This plan cannot be accepted. ${problems.join(" ")}`);
    }
  }

  const answer = { responseNote, respondedBy: req.user._id, respondedAt: new Date() };
  const update =
    decision === "Accepted"
      ? { $set: { status: "Accepted", ...answer } }
      : { $set: { status: "Draft", ...answer }, $unset: { submittedAt: 1 } };
  // A Draft is private to its Advisor, so a Coordinator must not learn one exists: 404, never "already decided".
  const existing = await GraduationPlan.findById(req.params.id).select("status").lean();
  if (!existing || existing.status === "Draft") fail(404, "Graduation plan not found");
  const decided = await Review.decideOnce(GraduationPlan, req.params.id, "Submitted", update, "Graduation plan");

  const plan = await PlanView.populatePlan(GraduationPlan.findById(decided._id)).lean();
  if (plan.student?._id) await NotificationService.notifyGraduationPlanDecision(plan.student._id, decision === "Accepted"); // req 117
  res.json({ success: true, data: PlanView.describePlan(plan), error: null });
}

// GET /api/graduationPlans/mine — req 114 — Student's own accepted plan.
// Only an Accepted plan is ever shown to the student (visibleTo); data is null until a Coordinator accepts one.
async function getMyAcceptedPlan(req, res) {
  const plan = await PlanView.populatePlan(
    GraduationPlan.findOne(GraduationPlanService.visibleTo(req.user)).sort({ respondedAt: -1, _id: -1 })
  ).lean();
  res.json({ success: true, data: plan ? PlanView.describePlan(plan) : null, error: null });
}

module.exports = {
  createPlan,
  getPlanStatus,
  getMyDraft,
  updatePlan,
  deletePlan,
  submitPlan,
  listPlans,
  getPlan,
  decidePlan,
  getMyAcceptedPlan,
};
