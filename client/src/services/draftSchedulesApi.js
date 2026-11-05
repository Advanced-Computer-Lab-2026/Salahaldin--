import { api } from './api.js';

const termQuery = (termId) => (termId ? `?academicTermId=${encodeURIComponent(termId)}` : '');
const termBody = (termId) => (termId ? { academicTermId: termId } : {});

export const draftSchedulesApi = {
  get: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}${termQuery(termId)}`, options),
  create: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}`, termBody(termId), options),
  removeCourse: (studentId, termId, courseId, options) =>
    api.patch(`/advisingSchedules/${studentId}/courses`, { action: 'removeNonMandatory', courseId, ...termBody(termId) }, options),
  save: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/save-draft`, termBody(termId), options),
  // req 60: { included: true, season: 'Winter' | 'Spring' } adds the bachelor project, { included: false } takes it off.
  setBachelorProject: (studentId, termId, body, options) =>
    api.patch(`/advisingSchedules/${studentId}/bachelor-project`, { ...body, ...termBody(termId) }, options)
};