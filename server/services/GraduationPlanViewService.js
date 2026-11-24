/**
 * services/GraduationPlanViewService.js
 *
 * How a graduation plan is read back (req 110-114). The planning rules live
 * in GraduationPlanService (req 103-107); this file only loads and shapes.
 *
 * - populatePlan(query): fills in the student, the creating Advisor, the
 *   Coordinator who answered, the exit-exam course and every assigned course
 *   and term.
 * - planRow(plan): one row of a list (req 110-112): the student, the Advisor,
 *   the status, when it was submitted, the Coordinator's answer, and totals.
 * - describePlan(plan): the row plus the courses grouped by term in calendar
 *   order, with the credit hours of each term (req 113, 114).
 *
 * Statuses: Draft (private to its creating Advisor, req 106), Submitted,
 * Accepted. There is no stored "Rejected": a rejection sends the plan back to
 * its Advisor as a Draft that keeps the Coordinator's note (req 113), which
 * planRow reports as returnedByCoordinator.
 */

const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const User = require("../models/User");

const COURSE_FIELDS = "courseCode courseName creditHours offeringSeason";
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };

const termLabel = (term) => (term ? `${term.season} ${term.year}` : null);

// Calendar order: by start date, else academic order (Winter of year Y, then Spring and Summer of Y+1).
function termRank(term) {
  if (term.termStart) return new Date(term.termStart).getTime();
  const academicYear = term.season === "Winter" ? term.year : term.year - 1;
  return Date.UTC(academicYear, 8 + SEASON_ORDER[term.season] * 4, 1);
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

function course(c) {
  if (!c || !c._id) return null;
  return {
    id: c._id,
    courseCode: c.courseCode,
    courseName: c.courseName,
    creditHours: c.creditHours ?? null,
    offeringSeason: c.offeringSeason || [],
  };
}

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
    // A Draft that carries a Coordinator answer was sent back by a rejection (req 113).
    returnedByCoordinator: plan.status === "Draft" && Boolean(plan.respondedAt),
    courseCount: assignments.length,
    totalHours: assignments.reduce((sum, a) => sum + (a.course?.creditHours || 0), 0),
    terms: [...terms.values()].sort((a, b) => termRank(a) - termRank(b)).map(termLabel),
    exitExamCourse: course(plan.exitExamCourse),
  };
}

function describePlan(plan) {
  const groups = new Map();
  for (const a of plan.courseAssignments || []) {
    if (!a.academicTerm || !a.course) continue;
    const key = String(a.academicTerm._id);
    if (!groups.has(key)) groups.set(key, { term: a.academicTerm, courses: [] });
    groups.get(key).courses.push(course(a.course));
  }
  const byTerm = [...groups.values()]
    .sort((a, b) => termRank(a.term) - termRank(b.term))
    .map(({ term, courses }) => ({
      academicTerm: { id: term._id, label: termLabel(term), season: term.season, year: term.year, termStart: term.termStart || null },
      courses: courses.sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
      totalHours: courses.reduce((sum, c) => sum + (c.creditHours || 0), 0),
    }));
  return { ...planRow(plan), byTerm };
}

module.exports = { populatePlan, planRow, describePlan, termLabel };
