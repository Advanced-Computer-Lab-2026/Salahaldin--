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
  // Suggest a draft: mandatory courses first, then clash-free groups with seats up to the hours, by the student's preferences.
  suggest: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/suggest-draft`, termBody(termId), options),
  save: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/save-draft`, termBody(termId), options),
  eligible: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}/eligible-courses${termQuery(termId)}`, options),
  creditHours: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}/credit-hours${termQuery(termId)}`, options),
  validation: (studentId, termId, options) => api.get(`/advisingSchedules/${studentId}/validation-issues${termQuery(termId)}`, options),
  markReady: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/ready-for-review`, termBody(termId), options),
  // req 60: { included: true, season: 'Winter' | 'Spring' } adds the bachelor project, { included: false } takes it off.
  // The server part is a teammate's and isn't on main yet. Expected: PATCH /api/advisingSchedules/:studentId/bachelor-project
  // with { included, season?, academicTermId? } -> the draft in the same shape as GET /api/advisingSchedules/:studentId,
  // with schedule.bachelorProject = { included, season }. 400/409 when a rule is broken (not eligible, too many courses).
  setBachelorProject: (studentId, termId, body, options) =>
    api.patch(`/advisingSchedules/${studentId}/bachelor-project`, { ...body, ...termBody(termId) }, options),
  courseSlots: (studentId, termId, courseId, options) =>
    api.get(`/advisingSchedules/${studentId}/courses/${encodeURIComponent(courseId)}/slots${termQuery(termId)}`, options),
  slots: (studentId, termId, body, options) => api.patch(`/advisingSchedules/${studentId}/slots`, { ...body, ...termBody(termId) }, options),
  process: (studentId, termId, options) => api.post(`/advisingSchedules/${studentId}/process`, termBody(termId), options),
  reopen: (studentId, termId, reason, options) => api.post(`/advisingSchedules/${studentId}/reopen`, { reason, ...termBody(termId) }, options)
};
