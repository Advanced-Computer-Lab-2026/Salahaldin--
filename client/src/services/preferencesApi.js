import { api } from './api.js';

const forTerm = (termId) => `?academicTermId=${encodeURIComponent(termId)}`;

export const preferencesApi = {
  get: (studentId, termId, options) => api.get(`/preferences/${studentId}${forTerm(termId)}`, options),
  save: (studentId, termId, body, options) => api.put(`/preferences/${studentId}${forTerm(termId)}`, body, options)
};