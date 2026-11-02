/**
 * services/GraduationPlanService.js
 *
 * Shared read rules for graduation plans (req 103-114).
 *
 * - planTerms(): the terms a plan may use. Req 103 says every remaining
 *   course goes to "the next Winter, Spring or Summer term", so these are the
 *   first Winter, the first Spring and the first Summer that start after the
 *   current term. That is how a plan covers "within one year" (req 113).
 * - describePlan(plan): one plan as the API returns it, with the courses
 *   grouped by term in calendar order and the credit hours of each term.
 * - acceptanceProblems(plan): the reasons a Coordinator may not accept a
 *   submitted plan (req 113). An empty list means it can be accepted.
 *
 * Statuses: Draft (private to the creating Advisor, req 106), Submitted,
 * Accepted. There is no stored "Rejected": a rejection sends the plan back
 * to Draft (req 113).
 */

const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const User = require("../models/User");
const ExitExamRequest = require("../models/ExitExamRequest");
const WorkflowStatusService = require("./WorkflowStatusService");

const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
const COURSE_FIELDS = "courseCode courseName creditHours offeringSeason";

const termLabel = (term) => (term ? `${term.season} ${term.year}` : null);

// Calendar order: by start date, falling back to academic order (Winter of year Y comes before Spring of Y+1).
function termRank(term) {
  if (term.termStart) return new Date(term.termStart).getTime();
  const academicYear = term.season === "Winter" ? term.year : term.year - 1;
  return Date.UTC(academicYear, 8 + SEASON_ORDER[term.season] * 5, 1);
}

async function planTerms() {
  const current = await WorkflowStatusService.getCurrentTerm();
  if (!current) return { current: null, terms: [] };
  const later = (await AcademicTerm.find().lean())
    .filter((term) => termRank(term) > termRank(current))
    .sort((a, b) => termRank(a) - termRank(b));
  const terms = ["Winter", "Spring", "Summer"]
    .map((season) => later.find((term) => term.season === season))
    .filter(Boolean)
    .sort((a, b) => termRank(a) - termRank(b));
  return { current, terms };
}

function populatePlan(query) {
  return query
    .populate({ path: "student", model: User, select: "fullName gucEmail studentId major currentSemester role" })
    .populate({ path: "createdBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "exitExamCourse", model: Course, select: COURSE_FIELDS })
    .populate({ path: "courseAssignments.course", model: Course, select: COURSE_FIELDS })
    .populate({ path: "courseAssignments.academicTerm", model: AcademicTerm, select: "year season termStart termEnd" });
}

const person = (user) => (user && user._id ? { id: user._id, fullName: user.fullName, gucEmail: user.gucEmail } : null);
const course = (c) =>
  c && c._id
    ? { id: c._id, courseCode: c.courseCode, courseName: c.courseName, creditHours: c.creditHours ?? null, offeringSeason: c.offeringSeason || [] }
    : null;

// The list row: no per-course detail.
function planRow(plan) {
  const assignments = plan.courseAssignments || [];
  const terms = new Map();
  for (const a of assignments) if (a.academicTerm) terms.set(String(a.academicTerm._id), a.academicTerm);
  return {
    id: plan._id,
    student: plan.student
      ? {
          id: plan.student._id,
          fullName: plan.student.fullName,
          gucEmail: plan.student.gucEmail,
          studentId: plan.student.studentId || null,
          major: plan.student.major || null,
          currentSemester: plan.student.currentSemester ?? null,
        }
      : null,
    advisor: person(plan.createdBy),
    status: plan.status,
    submittedAt: plan.submittedAt || null,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
    responseNote: plan.responseNote || null,
    respondedBy: person(plan.respondedBy),
    respondedAt: plan.respondedAt || null,
    // A Draft with a Coordinator response was sent back by a rejection (req 113).
    returnedByCoordinator: plan.status === "Draft" && Boolean(plan.respondedAt),
    courseCount: assignments.length,
    totalHours: assignments.reduce((sum, a) => sum + (a.course?.creditHours || 0), 0),
    terms: [...terms.values()].sort((a, b) => termRank(a) - termRank(b)).map(termLabel),
    exitExamCourse: course(plan.exitExamCourse),
  };
}

// The details view: the list row plus the courses grouped by term.
function describePlan(plan) {
  const groups = new Map();
  const unplaced = [];
  for (const a of plan.courseAssignments || []) {
    if (!a.academicTerm) {
      if (a.course) unplaced.push(course(a.course));
      continue;
    }
    const key = String(a.academicTerm._id);
    if (!groups.has(key)) groups.set(key, { term: a.academicTerm, courses: [] });
    if (a.course) groups.get(key).courses.push(course(a.course));
  }
  const byTerm = [...groups.values()]
    .sort((a, b) => termRank(a.term) - termRank(b.term))
    .map(({ term, courses }) => ({
      academicTerm: { id: term._id, label: termLabel(term), season: term.season, year: term.year },
      courses: courses.sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
      totalHours: courses.reduce((sum, c) => sum + (c.creditHours || 0), 0),
    }));
  return { ...planRow(plan), byTerm, unplacedCourses: unplaced };
}

// Why this submitted plan cannot be accepted, as sentences. [] means it can be.
async function acceptanceProblems(plan) {
  const problems = [];
  if (!plan.student || plan.student.role !== "AdvisingStudent") {
    problems.push("The plan's student is no longer an advising student.");
  }
  const assignments = plan.courseAssignments || [];
  if (assignments.length === 0 && !plan.exitExamCourse) problems.push("The plan has no courses.");
  if (assignments.some((a) => !a.course)) problems.push("The plan lists a course that no longer exists.");

  const { terms } = await planTerms();
  const allowed = new Set(terms.map((term) => String(term._id)));
  const outside = new Set();
  for (const a of assignments) {
    if (!a.academicTerm) outside.add("a course with no term");
    else if (!allowed.has(String(a.academicTerm._id))) outside.add(termLabel(a.academicTerm));
  }
  if (outside.size > 0) {
    const nextTerms = terms.map(termLabel).join(", ") || "none are set up";
    problems.push(
      `Every course must be in the next Winter, Spring or Summer term (${nextTerms}), so the student finishes within one year. Outside them: ${[...outside].join(", ")}.`
    );
  }
  for (const a of assignments) {
    if (a.course && a.academicTerm && Array.isArray(a.course.offeringSeason) && a.course.offeringSeason.length > 0
      && !a.course.offeringSeason.includes(a.academicTerm.season)) {
      problems.push(`${a.course.courseCode} is not offered in ${a.academicTerm.season}, but the plan puts it in ${termLabel(a.academicTerm)}.`);
    }
  }

  if (plan.exitExamCourse && plan.student) {
    const approved = await ExitExamRequest.exists({
      student: plan.student._id,
      course: plan.exitExamCourse._id,
      status: "Approved",
    });
    if (!approved) {
      problems.push(`The plan uses an exit exam for ${plan.exitExamCourse.courseCode}, but no approved exit-exam request exists for it.`);
    }
  }
  return problems;
}

module.exports = { planTerms, populatePlan, planRow, describePlan, acceptanceProblems, termLabel };
