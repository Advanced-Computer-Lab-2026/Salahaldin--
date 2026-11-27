import { api } from './api.js';

// Builds ?a=1&b=2 from an object, skipping empty values.
function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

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
 * GET /api/graduationPlans/status/:studentId              (req 103-107, Advisor, Coordinator)
 *   -> { current: { _id, status: "Submitted" | "Accepted", createdBy, submittedAt, respondedAt } | null, ownDraftId,
 *        returned, isAssignedAdvisor, canCreate, reason }: where the student's plan stands.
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
 *   draftFor only returns a Draft; a submitted or accepted plan is opened read-only with detail() below.
 *
 * GET /api/graduationPlans?status=&advisor=&submittedFrom=&submittedTo=&search=   (req 110-112, Advisor, Coordinator)
 *   -> { plans: [Row], total, filtered }. Advisor: own plans (drafts too). Coordinator: Submitted and Accepted only.
 *   Row: { id, student, advisor, status, submittedAt, createdAt, updatedAt, responseNote, respondedBy, respondedAt,
 *          returnedByCoordinator, courseCount, totalHours, terms: ["Spring 2027", ...], exitExamCourse }
 *
 * GET /api/graduationPlans/:id                            (req 110, 113)
 *   -> Row + { byTerm: [{ academicTerm: { id, label, season, year }, courses: [Course], totalHours }],
 *              acceptanceProblems: [string] (Submitted plans: what would stop an acceptance) }
 *
 * POST /api/graduationPlans/:id/decide                    (req 113, Coordinator)
 *   body: { decision: "Accepted" | "Rejected", responseNote } -> the plan. Rejected sends it back to the Advisor as a
 *   private Draft. 409 when it was already decided or cannot be accepted.
 *
 * GET /api/graduationPlans/mine                           (req 114, Advising Student)
 *   -> my Accepted plan (same shape as detail), or null.
 */
export const graduationPlansApi = {
  create: (body, options) => api.post('/graduationPlans', body, options),
  draftFor: (studentId, options) => api.get(`/graduationPlans/draft/${studentId}`, options),
  status: (studentId, options) => api.get(`/graduationPlans/status/${studentId}`, options),
  update: (id, body, options) => api.patch(`/graduationPlans/${id}`, body, options),
  remove: (id, options) => api.delete(`/graduationPlans/${id}`, options),
  submit: (id, options) => api.post(`/graduationPlans/${id}/submit`, undefined, options),
  list: (params, options) => api.get(`/graduationPlans${toQuery(params)}`, options),
  detail: (id, options) => api.get(`/graduationPlans/${encodeURIComponent(id)}`, options),
  decide: (id, body, options) => api.post(`/graduationPlans/${encodeURIComponent(id)}/decide`, body, options),
  mine: (options) => api.get('/graduationPlans/mine', options)
};
