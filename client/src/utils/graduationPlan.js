// Graduation plan rules (req 103). checkPlan is the same function as checkPlan in
// server/services/GraduationPlanBuildService.js, so the Advisor sees every problem while placing courses.
// The server checks the plan again before saving it.

// Builds the rules context from GET /api/graduationPlans/builder/:studentId.
export function planContext(data) {
  const courses = {};
  for (const [id, c] of Object.entries(data.courseIndex || {})) {
    courses[id] = { id, courseCode: c.courseCode, creditHours: 0, offeringSeason: [], prerequisites: [] };
  }
  for (const c of [...(data.remainingCourses || []), ...(data.electives || [])]) courses[c.id] = c;
  return {
    terms: data.terms || [],
    courses,
    remainingIds: (data.remainingCourses || []).map((c) => c.id),
    electiveIds: (data.electives || []).map((c) => c.id),
    passedIds: data.passedIds || [],
    inProgressIds: data.inProgressIds || [],
    exitExamCourseId: data.exitExamCourseId || null
  };
}

// Places every course that has no term yet in the earliest plan term that offers it and comes after the terms of
// its planned prerequisites. Courses already placed keep their term. Returns a new { courseId: termId } map.
export function autoPlace(ctx, placement, courseIds) {
  const next = { ...placement };
  const met = new Set([...ctx.passedIds, ...ctx.inProgressIds, ...(ctx.exitExamCourseId ? [ctx.exitExamCourseId] : [])]);
  const order = (termId) => ctx.terms.find((t) => t.id === termId)?.order ?? -1;
  const hours = (termId) =>
    Object.entries(next)
      .filter(([, t]) => t === termId)
      .reduce((sum, [id]) => sum + (ctx.courses[id]?.creditHours || 0), 0);
  for (let round = 0; round < courseIds.length; round += 1) {
    let changed = false;
    for (const id of courseIds) {
      if (next[id] || id === ctx.exitExamCourseId) continue;
      const course = ctx.courses[id];
      const pres = course.prerequisites.filter((p) => !met.has(p));
      if (pres.some((p) => !next[p])) continue; // wait until its prerequisites are placed
      const after = Math.max(-1, ...pres.map((p) => order(next[p])));
      const term = ctx.terms.find(
        (t) =>
          t.order > after && course.offeringSeason.includes(t.season) && (t.limitHours == null || hours(t.id) + course.creditHours <= t.limitHours)
      );
      if (term) {
        next[id] = term.id;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return next;
}

export function checkPlan(ctx, assignments) {
  const problems = [];
  const code = (id) => ctx.courses[id]?.courseCode || 'An unknown course';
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
      problems.push(`${course.courseCode} is not offered in ${term.season} (only ${course.offeringSeason.join(', ') || 'no season'}).`);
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
      problems.push(
        `${group.term.label} has ${group.hours} credit hours; the limit for semester ${group.term.semester} is ${group.term.limitHours}.`
      );
    }
  }

  let unassignedIds = ctx.remainingIds.filter((id) => !placed.has(id) && !flagged.has(id));
  const usesExitExam = Boolean(ctx.exitExamCourseId) && unassignedIds.includes(ctx.exitExamCourseId);
  if (usesExitExam) unassignedIds = unassignedIds.filter((id) => id !== ctx.exitExamCourseId);
  if (unassignedIds.length > 0) {
    problems.push(
      `${unassignedIds.length} remaining ${unassignedIds.length === 1 ? 'course is' : 'courses are'} not assigned: ${unassignedIds.map(code).join(', ')}.`
    );
  }
  return { problems, byTerm, unassignedIds, usesExitExam };
}
