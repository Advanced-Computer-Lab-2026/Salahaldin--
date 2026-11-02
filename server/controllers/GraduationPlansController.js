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
const Review = require("../services/RequestReviewService");
const PlanService = require("../services/GraduationPlanService");

const ADVISOR_STATUSES = ["Draft", "Submitted", "Accepted"];
const COORDINATOR_STATUSES = ["Submitted", "Accepted"]; // private drafts are never shown to a Coordinator (req 106, 110, 111)
const DECISIONS = ["Accepted", "Rejected"];

// POST /api/graduationPlans — req 103 — Assign every remaining course to a future term.
async function createPlan(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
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
// Advisor: the plans they created, drafts included (a draft is visible only to its creator).
// Coordinator: every Submitted or Accepted plan; private drafts are never returned.
// Query (all optional, combined with AND): status; search (student ID or name, plus the Advisor's name
// or GUC email for the Coordinator, req 112); advisor (Advisor id, Coordinator only); submittedFrom,
// submittedTo (YYYY-MM-DD, Cairo days, on the submission date, req 111). Newest activity first.
async function listPlans(req, res) {
  const isCoordinator = req.user.role === "Coordinator";
  const statusParam = Review.readText(req.query, "status");
  if (isCoordinator && statusParam === "Draft") {
    throw Review.httpError(400, "Private drafts are visible only to the Advisor who created them");
  }
  const status = Review.readChoice(req.query, "status", isCoordinator ? COORDINATOR_STATUSES : ADVISOR_STATUSES);
  const search = Review.readText(req.query, "search");
  const advisor = Review.readObjectId(req.query, "advisor");
  const submitted = Review.submittedRange(req.query);

  const scope = isCoordinator ? { status: { $in: COORDINATOR_STATUSES } } : { createdBy: req.user._id };
  const conditions = [scope];
  if (status) conditions.push({ status });
  if (advisor && isCoordinator) conditions.push({ createdBy: new mongoose.Types.ObjectId(advisor) });
  if (submitted) conditions.push({ submittedAt: submitted });
  if (search) {
    const lookups = [Review.matchingUserIds(search, ["AdvisingStudent"], ["studentId", "fullName"])];
    if (isCoordinator) lookups.push(Review.matchingUserIds(search, ["Advisor"], ["fullName", "gucEmail"]));
    const [studentIds, advisorIds = []] = await Promise.all(lookups);
    conditions.push({ $or: [{ student: { $in: studentIds } }, { createdBy: { $in: advisorIds } }] });
  }

  const [plans, total] = await Promise.all([
    PlanService.populatePlan(GraduationPlan.find({ $and: conditions })).sort({ submittedAt: -1, updatedAt: -1, _id: -1 }).lean(),
    GraduationPlan.countDocuments(scope),
  ]);
  const rows = plans.map(PlanService.planRow);
  res.json({ success: true, data: { plans: rows, total, filtered: rows.length }, error: null });
}

// The plan if the caller may see it: a Draft only by its creator; an Advisor only their own plans;
// a Coordinator any Submitted or Accepted plan. Anything else reads as "not found".
async function visiblePlan(req) {
  Review.requireObjectId(req.params.id, "plan id");
  const plan = await PlanService.populatePlan(GraduationPlan.findById(req.params.id)).lean();
  const isCreator = plan && String(plan.createdBy?._id) === String(req.user._id);
  const visible =
    plan && (req.user.role === "Coordinator" ? COORDINATOR_STATUSES.includes(plan.status) : isCreator);
  if (!visible) throw Review.httpError(404, "Graduation plan not found");
  return plan;
}

// GET /api/graduationPlans/:id — req 110, 113 — One plan with its courses grouped by term.
// For a Submitted plan it also lists what would block acceptance (req 113).
async function getPlan(req, res) {
  const plan = await visiblePlan(req);
  const data = PlanService.describePlan(plan);
  data.acceptanceProblems = plan.status === "Submitted" ? await PlanService.acceptanceProblems(plan) : [];
  res.json({ success: true, data, error: null });
}

// POST /api/graduationPlans/:id/decide — req 113 — Accept, or reject — rejection resets status straight back to Draft, no persisted Rejected state.
// Body: { decision: "Accepted" | "Rejected", responseNote }. Only a Submitted plan can be decided, once.
// Accepted: confirms the student can finish the remaining requirements within one year; refused while
// acceptanceProblems() finds a reason. Rejected: the plan goes back to its creating Advisor as a private
// Draft (submittedAt is cleared) that can be corrected and resubmitted; the note stays on it.
async function decidePlan(req, res) {
  const { decision, responseNote } = Review.readDecision(req.body, DECISIONS);
  if (decision === "Accepted") {
    Review.requireObjectId(req.params.id, "plan id");
    const plan = await PlanService.populatePlan(GraduationPlan.findById(req.params.id)).lean();
    if (plan && plan.status === "Submitted") {
      const problems = await PlanService.acceptanceProblems(plan);
      if (problems.length > 0) throw Review.httpError(409, `This plan cannot be accepted. ${problems.join(" ")}`);
    }
  }
  const decidedFields = { responseNote, respondedBy: req.user._id, respondedAt: new Date() };
  const update =
    decision === "Accepted"
      ? { $set: { status: "Accepted", ...decidedFields } }
      : { $set: { status: "Draft", ...decidedFields }, $unset: { submittedAt: 1 } };
  const decided = await Review.decideOnce(GraduationPlan, req.params.id, "Submitted", update, "Graduation plan");
  const plan = await PlanService.populatePlan(GraduationPlan.findById(decided._id)).lean();
  res.json({ success: true, data: PlanService.describePlan(plan), error: null });
}

// GET /api/graduationPlans/mine — req 114 — Student's own accepted plan.
// Only an Accepted plan is ever shown to the student; data is null until the Coordinator accepts one.
async function getMyAcceptedPlan(req, res) {
  const plan = await PlanService.populatePlan(
    GraduationPlan.findOne({ student: req.user._id, status: "Accepted" }).sort({ respondedAt: -1, _id: -1 })
  ).lean();
  res.json({ success: true, data: plan ? PlanService.describePlan(plan) : null, error: null });
}

module.exports = {
  createPlan,
  updatePlan,
  deletePlan,
  submitPlan,
  listPlans,
  getPlan,
  decidePlan,
  getMyAcceptedPlan,
};
