import { api } from './api.js';

/*
 * Graduation plans (req 103-114). Routes are in server/routes/GraduationPlansRoutes.js.
 *
 * POST /api/graduationPlans                               (req 103, Advisor)
 *   body: { studentId, courseAssignments: [{ course: <courseId>, academicTerm: <termId> }], exitExamCourse?: <courseId> }
 *   -> 201 with the created Draft plan (GraduationPlan model: student, createdBy, courseAssignments, exitExamCourse, status).
 *
 * NOTE: GraduationPlansController.createPlan still answers 501 Not Implemented. The body above follows the
 * GraduationPlan model; confirm it with the backend owner once the handler exists, and adjust it here only.
 */
export const graduationPlansApi = {
  create: (body, options) => api.post('/graduationPlans', body, options)
};
