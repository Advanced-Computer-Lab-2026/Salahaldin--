/**
 * services/GraduationPlanBuildService.js
 *
 * The rules for building a graduation plan (req 103). client/src/utils/graduationPlan.js runs the same checks in
 * the browser so the Advisor sees every problem while placing courses; the server checks again before saving.
 *
 * From the Requirements sheet: every remaining course is assigned to the next Winter, Spring or Summer term. Offering
 * seasons and prerequisite order must be respected. Each term stays within the student's standard (or separately
 * approved) credit-hour limit. An approved exit exam may replace the single failed course it covers.
 *
 * Decisions taken where the sheet is silent (change them here and in the client file together):
 *   - Plan terms are the first Winter, the first Spring and the first Summer term that start after the current term
 *     and already exist (the Administrator creates terms, req 16). The same rule PR #91 used for req 110-113.
 *   - Remaining courses are the major's non-elective catalogue courses that are not passed and not in the student's
 *     processed schedule of the current term (those are in progress), the same as academic history (req 54).
 *     Electives may be added to a plan, but none is forced because the catalogue cannot say which ones count.
 *   - A prerequisite is met when it is passed, in progress this term, covered by the approved exit exam, or planned in
 *     an earlier plan term.
 *   - The limit of a term is the CreditHoursService allowance for the semester the student will be in then: each
 *     Winter or Spring term after the current one adds a semester, Summer does not. Probation applies. The sheet's
 *     "separately approved" limit has no per-term record yet (extra-hours requests carry no term), so it is not used.
 */

const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const ExitExamRequest = require("../models/ExitExamRequest");
const AcademicRecordsService = require("./AcademicRecordsService");
const CreditHoursService = require("./CreditHoursService");
const WorkflowStatusService = require("./WorkflowStatusService");

const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const COURSE_FIELDS = "courseCode courseName creditHours courseType offeringSeason prerequisites recommendedSemester";

const termLabel = (term) => `${term.season} ${term.year}`;

// Calendar order: by start date, falling back to academic order (Winter of year Y comes before Spring of Y+1).
function termRank(term) {
  if (term.termStart) return new Date(term.termStart).getTime();
  const academicYear = term.season === "Winter" ? term.year : term.year - 1;
  return Date.UTC(academicYear, 8 + SEASON_ORDER[term.season] * 5, 1);
}

// The next Winter, Spring and Summer after the current term, in calendar order, each with its credit-hour limit.
async function planTerms(student) {
  const current = await WorkflowStatusService.getCurrentTerm();
  if (!current) return { current: null, terms: [] };
  const later = (await AcademicTerm.find().lean()).filter((t) => termRank(t) > termRank(current)).sort((a, b) => termRank(a) - termRank(b));
  const picked = ["Winter", "Spring", "Summer"]
    .map((season) => later.find((t) => t.season === season))
    .filter(Boolean)
    .sort((a, b) => termRank(a) - termRank(b));
  let semester = Number.isInteger(student.currentSemester) ? student.currentSemester : null;
  const terms = picked.map((t, index) => {
    if (semester !== null && t.season !== "Summer") semester += 1;
    const allowance = CreditHoursService.allowanceFor({ ...student, currentSemester: semester });
    return {
      id: String(t._id),
      label: termLabel(t),
      season: t.season,
      year: t.year,
      order: index,
      semester,
      limitHours: allowance.allowedHours,
    };
  });
  return { current, terms };
}

const courseView = (c) => ({
  id: String(c._id),
  courseCode: c.courseCode,
  courseName: c.courseName,
  creditHours: Number.isFinite(c.creditHours) ? c.creditHours : 0,
  courseType: c.courseType || null,
  offeringSeason: c.offeringSeason || [],
  recommendedSemester: c.recommendedSemester ?? null,
  prerequisites: (c.prerequisites || []).map((p) => String(p._id || p)),
});

/**
 * Everything the plan rules need for one advising student. Returns
 * { current, terms, courses: { id -> course }, remainingIds, electiveIds, passedIds, inProgressIds, exitExamCourseId, statusOf }.
 */
async function loadContext(student) {
  const { current, terms } = await planTerms(student);
  const [catalogue, results, schedule, exitExam] = await Promise.all([
    Course.find({ facultyMajor: student.major }).select(COURSE_FIELDS).sort({ recommendedSemester: 1, courseCode: 1 }).lean(),
    AcademicRecordsService.readResults(student._id),
    current
      ? AdvisingStudentSchedule.findOne({ student: student._id, academicTerm: current._id, status: "Processed" }).select("courses.course").lean()
      : null,
    ExitExamRequest.findOne({ student: student._id, status: "Approved" }).sort({ respondedAt: -1 }).select("course").lean(),
  ]);
  const { byCourse, passedCourseIds } = AcademicRecordsService.classifyResults(results);
  const inProgressIds = new Set((schedule?.courses || []).map((entry) => String(entry.course)));
  const courses = {};
  for (const c of catalogue) courses[String(c._id)] = courseView(c);
  // Prerequisites from outside the major's catalogue still need a code to be named in a problem.
  const outside = [...new Set(Object.values(courses).flatMap((c) => c.prerequisites))].filter((id) => !courses[id]);
  if (outside.length) {
    for (const c of await Course.find({ _id: { $in: outside } }).select(COURSE_FIELDS).lean()) courses[String(c._id)] = courseView(c);
  }
  const open = catalogue.filter((c) => !passedCourseIds.has(String(c._id)) && !inProgressIds.has(String(c._id)));
  const statusOf = (id) => {
    if (passedCourseIds.has(id)) return "Passed";
    if (inProgressIds.has(id)) return "In progress";
    const attempts = byCourse.get(id)?.attempts || [];
    if (attempts.length === 0) return "Not taken";
    return attempts.every((a) => a.grade === "FA") ? "Unattended" : "Failed";
  };
  // An approved exit exam only helps for a course that is still failed.
  const exitId = exitExam && ["Failed", "Unattended"].includes(statusOf(String(exitExam.course))) ? String(exitExam.course) : null;
  return {
    current,
    terms,
    courses,
    remainingIds: open.filter((c) => c.courseType !== "Elective").map((c) => String(c._id)),
    electiveIds: open.filter((c) => c.courseType === "Elective").map((c) => String(c._id)),
    passedIds: [...passedCourseIds],
    inProgressIds: [...inProgressIds],
    exitExamCourseId: exitId,
    statusOf,
  };
}

/**
 * Pure check of a plan. ctx: { terms, courses, remainingIds, electiveIds, passedIds, inProgressIds, exitExamCourseId }.
 * assignments: [{ course, academicTerm }] as ids. Returns { problems, byTerm, unassignedIds, usesExitExam }.
 * The same function body is in client/src/utils/graduationPlan.js.
 */
function checkPlan(ctx, assignments) {
  const problems = [];
  const code = (id) => ctx.courses[id]?.courseCode || "An unknown course";
  const termsById = new Map(ctx.terms.map((t) => [t.id, t]));
  const plannable = new Set([...ctx.remainingIds, ...ctx.electiveIds]);
  const placed = new Map(); // course id -> term
  const flagged = new Set(); // courses that already have their own problem, so they are not also listed as unassigned

  for (const a of assignments) {
    const courseId = String(a.course);
    const term = termsById.get(String(a.academicTerm));
    if (!ctx.courses[courseId]) {
      problems.push("A planned course is not in the student's major catalogue.");
      continue;
    }
    flagged.add(courseId);
    if (!plannable.has(courseId)) {
      problems.push(`${code(courseId)} is already passed or in progress, so it cannot be planned.`);
      continue;
    }
    if (!term) {
      problems.push(`${code(courseId)} is placed in a term that is not one of the next Winter, Spring or Summer terms.`);
      continue;
    }
    if (placed.has(courseId)) {
      problems.push(`${code(courseId)} is planned more than once.`);
      continue;
    }
    flagged.delete(courseId);
    placed.set(courseId, term);
  }

  const met = new Set([...ctx.passedIds, ...ctx.inProgressIds]);
  if (ctx.exitExamCourseId) met.add(ctx.exitExamCourseId);
  for (const [courseId, term] of placed) {
    const course = ctx.courses[courseId];
    if (!course.offeringSeason.includes(term.season)) {
      problems.push(`${course.courseCode} is not offered in ${term.season} (only ${course.offeringSeason.join(", ") || "no season"}).`);
    }
    for (const pre of course.prerequisites) {
      if (met.has(pre)) continue;
      const preTerm = placed.get(pre);
      if (preTerm && preTerm.order < term.order) continue;
      problems.push(
        preTerm
          ? `${course.courseCode} needs ${code(pre)} first, but ${code(pre)} is planned in ${preTerm.label}, not before ${term.label}.`
          : `${course.courseCode} needs ${code(pre)} first, and ${code(pre)} is not passed or planned in an earlier term.`
      );
    }
  }

  const byTerm = ctx.terms.map((t) => {
    const ids = [...placed].filter(([, term]) => term.id === t.id).map(([id]) => id);
    const hours = ids.reduce((sum, id) => sum + ctx.courses[id].creditHours, 0);
    return { term: t, courseIds: ids, hours };
  });
  for (const group of byTerm) {
    if (group.term.limitHours != null && group.hours > group.term.limitHours) {
      problems.push(`${group.term.label} has ${group.hours} credit hours; the limit for semester ${group.term.semester} is ${group.term.limitHours}.`);
    }
  }

  let unassignedIds = ctx.remainingIds.filter((id) => !placed.has(id) && !flagged.has(id));
  const usesExitExam = Boolean(ctx.exitExamCourseId) && unassignedIds.includes(ctx.exitExamCourseId);
  if (usesExitExam) unassignedIds = unassignedIds.filter((id) => id !== ctx.exitExamCourseId);
  if (unassignedIds.length > 0) {
    problems.push(
      `${unassignedIds.length} remaining ${unassignedIds.length === 1 ? "course is" : "courses are"} not assigned: ${unassignedIds.map(code).join(", ")}.`
    );
  }
  return { problems, byTerm, unassignedIds, usesExitExam };
}

module.exports = { SEASON_ORDER, termRank, termLabel, planTerms, loadContext, checkPlan, COURSE_FIELDS };
