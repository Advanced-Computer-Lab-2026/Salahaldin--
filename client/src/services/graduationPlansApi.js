import { api } from './api.js';

/*
 * Graduation plans (req 103-114). Routes are in server/routes/GraduationPlansRoutes.js.
 *
 * POST /api/graduationPlans                               (req 103, Advisor)
 *   body: { student, courseAssignments: [{ course: <courseId>, academicTerm: <termId> }], exitExamCourse?: <courseId> }
 *   -> 201 with the created Draft plan (GraduationPlan model: student, createdBy, courseAssignments, exitExamCourse, status).
 *
 * GET /api/graduationPlans/draft/:studentId               (req 104, Advisor)
 *   -> the signed-in Advisor's own Draft plan for the student, or null when there is none.
 *
 * PATCH /api/graduationPlans/:id                          (req 104, Advisor who created it)
 *   body: { courseAssignments, exitExamCourse? } - the whole plan again; an omitted exitExamCourse clears it.
 *   -> 200 with the updated plan. 409 once the plan is no longer a draft.
 *
 * DELETE /api/graduationPlans/:id                         (req 105, Advisor who created it)
 *   -> 200 { id } of the deleted plan; a hard delete (drafts are private, so nobody else saw it). Only while it is a
 *   draft: 409 "A submitted plan cannot be deleted" once it was submitted, 404 when it no longer exists (or is
 *   another Advisor's draft).
 *
 * POST /api/graduationPlans/:id/submit                    (req 107, Advisor who created it)
 *   -> 200 with the plan, now { status: "Submitted", submittedAt }. Only when every remaining course is assigned to
 *   the next Winter, Spring or Summer term, or the only unassigned failed course has an approved exit exam (400
 *   otherwise, naming the rules it breaks). The plan is then read-only (update/delete answer 409) and the
 *   Coordinator is notified. 409 when it is not a draft any more or the student already has a submitted plan.
 *   NOTE: draftFor only returns a Draft, so a submitted plan cannot be reopened yet (listing plans, req 110-112,
 *   is not built).
 */
export const graduationPlansApi = {
  create: (body, options) => api.post('/graduationPlans', body, options),
  draftFor: (studentId, options) => api.get(`/graduationPlans/draft/${studentId}`, options),
  update: (id, body, options) => api.patch(`/graduationPlans/${id}`, body, options),
  remove: (id, options) => api.delete(`/graduationPlans/${id}`, options),
  submit: (id, options) => api.post(`/graduationPlans/${id}/submit`, undefined, options)
};
