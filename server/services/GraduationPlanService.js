/**
 * services/GraduationPlanService.js
 *
 * The rules for building a graduation plan (req 103). client/src/utils/graduationPlan.js runs the
 * same checks in the browser so the Advisor sees problems early; this file is the authority.
 *
 * From the Requirements sheet: every remaining course is assigned to the next Winter, Spring or
 * Summer term; offering seasons and prerequisite order are respected; each term stays within the
 * student's credit-hour limit; an approved exit exam may replace the single failed course it covers.
 *
 * Decisions taken where the sheet is silent:
 *   - Remaining courses = the academic history's remaining list (req 54) minus electives. Electives
 *     may be planned later, but none is forced because the catalogue cannot say which ones count.
 *   - Plan terms = the first not-yet-started term of each season (ExitExamService.nextTerms, req 108).
 *   - Term limit = CreditHoursService.allowanceFor(student).allowedHours for every term (probation
 *     applies). A "separately approved" limit is not used: extra-hours requests carry no term yet.
 *   - A prerequisite is met when it is passed or in progress, covered by the approved exit exam, or
 *     planned in a STRICTLY earlier plan term.
 *
 * Unfinished plans (req 106): a draft may be saved before it is complete. checkPlan(..., { unfinished: true })
 * still rejects anything wrong in what IS assigned, but allows courses without a term and prerequisites not
 * placed yet. The strict check (the default) runs when the plan is submitted (req 107).
 *
 * Deliverable: loadContext(student) gathers what a plan is checked against; checkPlan(ctx,
 * assignments, exitExamCourse, { unfinished }) returns the list of problems (empty when the plan is valid);
 * isComplete(...) says whether it is finished; visibleTo(user) is the one privacy filter for listing plans.
 */

const User = require("../models/User");
const ExitExamRequest = require("../models/ExitExamRequest");
const AcademicHistoryService = require("./AcademicHistoryService");
const CreditHoursService = require("./CreditHoursService");
const ExitExamService = require("./ExitExamService");

async function loadContext(student) {
  const history = await AcademicHistoryService.buildHistory(student); // throws 409 when major/term is missing
  const terms = await ExitExamService.nextTerms();
  const approvedExam = await ExitExamRequest.findOne({ student: student._id, status: "Approved" }).lean();
  // findAdvisingStudent does not select these two, and the probation cut depends on them.
  const standing = await User.findById(student._id).select("gpa academicStanding").lean();

  // Unfinished = not passed and not in progress. Electives stay here because they can be prerequisites.
  const unfinishedIds = new Set(history.remaining.map((c) => String(c._id)));
  // Only non-electives must be planned.
  const required = history.remaining.filter((c) => c.courseType !== "Elective");

  return {
    required,
    unfinishedIds,
    terms,
    limit: CreditHoursService.allowanceFor({ ...student, gpa: standing?.gpa, academicStanding: standing?.academicStanding }).allowedHours,
    exitExamCourseId: approvedExam ? String(approvedExam.course) : null,
  };
}

// `unfinished` (req 106) checks a plan that is still being worked on: what IS assigned must be valid, but a course may
// be left without a term and a prerequisite may not be placed yet. Submitting (req 107) uses the strict check.
function checkPlan(ctx, assignments, exitExamCourse, { unfinished = false } = {}) {
  const problems = [];
  const termIndex = new Map(ctx.terms.map((t, i) => [String(t._id), i]));
  const required = new Map(ctx.required.map((c) => [String(c._id), c]));
  const placed = new Map(); // courseId -> termId

  // 1. Each assignment: a remaining course, placed once, in one of the next terms.
  for (const { course, academicTerm } of assignments) {
    const c = required.get(course);
    if (!c) { problems.push(`Course ${course} is not one of the student's remaining courses.`); continue; }
    if (placed.has(course)) { problems.push(`${c.courseCode} is assigned more than once.`); continue; }
    if (!termIndex.has(academicTerm)) { problems.push(`${c.courseCode} is assigned to a term that is not the next Winter, Spring or Summer.`); continue; }
    placed.set(course, academicTerm);
  }

  // 2. The exit exam: only the course an APPROVED request covers, and never also in a term.
  if (exitExamCourse && exitExamCourse !== ctx.exitExamCourseId) {
    problems.push("The exit exam does not match the student's approved exit-exam request.");
  }
  if (exitExamCourse && placed.has(exitExamCourse)) {
    problems.push("A course covered by the exit exam cannot also be assigned to a term.");
  }

  // 3. Every remaining course is placed (or covered by the exit exam).
  if (!unfinished) {
    for (const [id, c] of required) {
      if (!placed.has(id) && id !== exitExamCourse) problems.push(`${c.courseCode} is not assigned to a term.`);
    }
  }

  // 4. Season and prerequisite order, per placed course.
  for (const [id, termId] of placed) {
    const c = required.get(id);
    const term = ctx.terms[termIndex.get(termId)];
    if (c.offeringSeason?.length && !c.offeringSeason.includes(term.season)) {
      problems.push(`${c.courseCode} is only offered in ${c.offeringSeason.join(" and ")}, not ${term.season}.`);
    }
    for (const pre of c.prerequisites || []) {
      const preId = String(pre._id);
      if (!ctx.unfinishedIds.has(preId) || preId === exitExamCourse) continue; // passed, in progress, or exit exam
      const preTerm = placed.get(preId);
      // A prerequisite not placed yet is fine in an unfinished plan; placed in the same or a later term is never fine.
      if (preTerm === undefined ? !unfinished : termIndex.get(preTerm) >= termIndex.get(termId)) {
        problems.push(`${pre.courseCode} must be planned in an earlier term than ${c.courseCode}.`);
      }
    }
  }

  // 5. Credit hours per term.
  if (Number.isFinite(ctx.limit)) {
    for (const t of ctx.terms) {
      const hours = [...placed]
        .filter(([, termId]) => termId === String(t._id))
        .reduce((sum, [id]) => sum + (required.get(id).creditHours || 0), 0);
      if (hours > ctx.limit) problems.push(`${t.season} ${t.year} has ${hours} credit hours, more than the ${ctx.limit}-hour allowance.`);
    }
  }

  return problems;
}

// Whether the plan is finished: it passes the strict check (every remaining course placed or covered by the approved
// exit exam, prerequisites in order). Computed when read, never stored.
function isComplete(ctx, assignments, exitExamCourse) {
  return checkPlan(ctx, assignments, exitExamCourse).length === 0;
}

// The one rule for who may see which plans (req 106, 110-114), as a MongoDB filter. A private draft belongs to the
// Advisor who made it and to nobody else until it is submitted.
//   Advisor      -> only the plans they created, drafts included
//   Coordinator  -> every submitted or accepted plan, never a draft
//   Advising Student -> only their own ACCEPTED plan (req 114)
function visibleTo(user) {
  if (user.role === "Advisor") return { createdBy: user._id };
  if (user.role === "Coordinator") return { status: { $in: ["Submitted", "Accepted"] } };
  if (user.role === "AdvisingStudent") return { student: user._id, status: "Accepted" };
  return { _id: null }; // any other role sees nothing
}

module.exports = { loadContext, checkPlan, isComplete, visibleTo };
