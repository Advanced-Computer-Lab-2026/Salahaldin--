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
 */
export const graduationPlansApi = {
  create: (body, options) => api.post('/graduationPlans', body, options),
  draftFor: (studentId, options) => api.get(`/graduationPlans/draft/${studentId}`, options),
  update: (id, body, options) => api.patch(`/graduationPlans/${id}`, body, options)
};
