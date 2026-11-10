import { api } from './api.js';

const termQuery = (termId) => (termId ? `?academicTermId=${encodeURIComponent(termId)}` : '');
const termBody = (termId) => (termId ? { academicTermId: termId } : {});

export const draftSchedulesApi = {
  get: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}${termQuery(termId)}`, options),
  create: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}`, termBody(termId), options),
  selectMandatory: (studentId, termId, courseIds, options) =>
    api.patch(`/advisingSchedules/${studentId}/courses`, { action: 'selectMandatory', courseIds, ...termBody(termId) }, options),
  addCourse: (studentId, termId, courseId, options) =>
    api.patch(`/advisingSchedules/${studentId}/courses`, { action: 'addNonMandatory', courseId, ...termBody(termId) }, options),
  removeCourse: (studentId, termId, courseId, options) =>
    api.patch(`/advisingSchedules/${studentId}/courses`, { action: 'removeNonMandatory', courseId, ...termBody(termId) }, options),
  save: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/save-draft`, termBody(termId), options),
  eligible: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}/eligible-courses${termQuery(termId)}`, options),
  creditHours: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}/credit-hours${termQuery(termId)}`, options),
  validation: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}/validation-issues${termQuery(termId)}`, options),
  markReady: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/ready-for-review`, termBody(termId), options)
};
