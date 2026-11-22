// Planning rules for a graduation plan (req 103), used by GraduationPlanPage to guide the Advisor before saving.
// The server is still the authority; these checks only stop obvious mistakes early.
//   - every remaining course is assigned (an approved exit exam may replace the single failed course it covers)
//   - a course only goes to a term whose season it is offered in
//   - a prerequisite still to be taken goes to an EARLIER term than the course that needs it
//   - each term stays within the student's credit-hour allowance

import { termName } from './academicTerms.js';

// The terms a plan can use: the NEXT Winter, the next Spring and the next Summer, i.e. the first term of each
// season that has not started yet, earliest first. Same rule as the server (GraduationPlanService, ExitExamService).
export function nextTerms(terms = [], now = new Date()) {
  const upcoming = terms
    .filter((t) => new Date(t.termStart) > now)
    .sort((a, b) => new Date(a.termStart) - new Date(b.termStart));
  return ['Winter', 'Spring', 'Summer']
    .map((season) => upcoming.find((t) => t.season === season))
    .filter(Boolean)
    .sort((a, b) => new Date(a.termStart) - new Date(b.termStart));
}

// Terms a course may be placed in. A course with no recorded season can go anywhere.
export function termsFor(course, terms) {
  if (!course.seasons?.length) return terms;
  return terms.filter((t) => course.seasons.includes(t.season));
}

// Credit hours planned in each term: { [termId]: hours }.
export function hoursByTerm(remaining, assignments) {
  const totals = {};
  remaining.forEach((course) => {
    const termId = assignments[course.id];
    if (termId) totals[termId] = (totals[termId] || 0) + (course.hours || 0);
  });
  return totals;
}

export const courseField = (id) => `gp-course-${id}`;
export const termField = (id) => `gp-term-${id}`;

/*
 * Every problem in the plan, keyed by the id of the control to fix (courseField / termField), in page order.
 * remaining: normalizeHistory(...).remaining  ·  assignments: { [courseId]: termId }
 * limit: allowed hours per term (null when unknown)  ·  exitExamCourseId: the course an approved exit exam replaces
 * unfinishedIds: every course the student has not passed and is not taking now, electives included (they can be
 * prerequisites). A prerequisite outside this set is already met, as on the server.
 * unfinished (req 106): check an unfinished draft, as the server does with `unfinished: true`. A course with no term
 * yet, or whose prerequisite has no term yet, is not a problem; what is placed must still be right (season,
 * prerequisite order, allowance).
 */
export function validatePlan({ remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds, unfinished = false }) {
  const errors = {};
  const order = new Map(terms.map((t, i) => [String(t._id), i]));
  const byId = new Map(terms.map((t) => [String(t._id), t]));
  const remainingIds = new Set(remaining.map((c) => c.id));

  remaining.forEach((course) => {
    if (course.id === exitExamCourseId) return; // covered by the approved exit exam
    const termId = assignments[course.id];
    if (!termId) {
      if (!unfinished) errors[courseField(course.id)] = `Assign ${course.code} to a term.`;
      return;
    }
    const term = byId.get(termId);
    if (course.seasons?.length && term && !course.seasons.includes(term.season)) {
      errors[courseField(course.id)] = `${course.code} is only offered in ${course.seasons.join(' and ')}, not ${term.season}.`;
      return;
    }
    // Prerequisites still to be taken in this plan must come first.
    for (const pre of course.prerequisites || []) {
      if (pre.status !== 'missing' || !unfinishedIds?.has(pre.id) || pre.id === exitExamCourseId) continue;
      if (!remainingIds.has(pre.id)) {
        // An unfinished elective is never part of the plan, so a course that needs it cannot be planned yet. An
        // unfinished draft may keep it for now (the server allows it); only the complete plan must solve it.
        if (unfinished) continue;
        errors[courseField(course.id)] = `${course.code} needs ${pre.code}, which the student has not passed and which is not part of this plan.`;
        break;
      }
      const preTerm = assignments[pre.id];
      if (!preTerm) {
        if (unfinished) continue; // placed later, when the draft is finished
        errors[courseField(course.id)] = `Assign its prerequisite ${pre.code} to an earlier term first.`;
        break;
      }
      if (order.get(preTerm) >= order.get(termId)) {
        errors[courseField(course.id)] = `${pre.code} must be taken before ${course.code}: move ${course.code} to a later term than ${termName(byId.get(preTerm))}.`;
        break;
      }
    }
  });

  if (Number.isFinite(limit)) {
    const totals = hoursByTerm(remaining.filter((c) => c.id !== exitExamCourseId), assignments);
    terms.forEach((t) => {
      const hours = totals[String(t._id)] || 0;
      if (hours > limit) {
        errors[termField(t._id)] = `${termName(t)} has ${hours} credit hours, more than the ${limit}-hour allowance. Move a course to another term.`;
      }
    });
  }

  return errors;
}
