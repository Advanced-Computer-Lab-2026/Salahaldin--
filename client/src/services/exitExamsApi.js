import { api } from './api.js';

// req 108: exit-exam requests (Advisor).
export const exitExamsApi = {
  eligibility: (studentId, options) => api.get(`/exitExamRequests/eligibility/${studentId}`, options),
  create: (body, options) => api.post('/exitExamRequests', body, options)
};
