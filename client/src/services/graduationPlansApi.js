import { api } from './api.js';

export const graduationPlansApi = {
  // req 103: plan terms with their credit-hour limits, remaining courses, electives, the approved exit exam and the
  // plans this Advisor can see for the student.
  builder: (studentId, options) => api.get(`/graduationPlans/builder/${studentId}`, options),
  // req 103: body { student, assignments: [{ course, academicTerm }] }. Saved as a draft.
  create: (body, options) => api.post('/graduationPlans', body, options)
};
