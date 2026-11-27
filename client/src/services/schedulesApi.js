import { api } from './api.js';

/*
 * A student's schedule for one term (req 31-33), served by server/services/ScheduleViewService.js.
 * Without academicTermId the server uses the current term (the latest term that has started).
 *
 * GET /api/normalSchedules/:studentId      (Normal Student: own only; staff read-only)
 * GET /api/advisingSchedules/:studentId    (Advising Student: own only, once Ready for Student Review)
 *   { student: { _id, fullName, studentId }, academicTerm: { _id, year, season }, status, isFinal,
 *     groupNumber (normal) | version (advising),
 *     courses: [{ course: { _id, courseCode, courseName, creditHours }, isMandatory (advising only),
 *                 slots: [{ slotId, type, groupNumber, day, startTime, endTime, room }] }],
 *     totalCreditHours, weekly }
 *   404 "No schedule available" when there is none the viewer may see (incomplete drafts look the same).
 *
 * GET /api/normalSchedules/:studentId/swap-eligible-groups   (req 34, Normal Student: own only)
 *   { academicTerm, currentGroup: { groupNumber, courseCodes }, groups: [{ _id, groupNumber, lectureGroups,
 *     courses: [{ course, groups, slots }], totalCreditHours, weekly }] }
 *   only the other groups of the same term and major whose course codes are exactly the student's.
 *   404 when the student has no schedule in the term yet.
 *
 * GET /api/{normal|advising}Schedules/:studentId/download?academicTermId=<id>   (req 49, the student's own only)
 *   -> a PDF file. The term is required. 409 "Only a processed schedule may be downloaded" until it is final.
 */
const termQuery = (academicTermId) => (academicTermId ? `?academicTermId=${encodeURIComponent(academicTermId)}` : '');

export const schedulesApi = {
  normal: (studentId, academicTermId, options) => api.get(`/normalSchedules/${studentId}${termQuery(academicTermId)}`, options),
  advising: (studentId, academicTermId, options) => api.get(`/advisingSchedules/${studentId}${termQuery(academicTermId)}`, options),
  swapGroups: (studentId, academicTermId, options) =>
    api.get(`/normalSchedules/${studentId}/swap-eligible-groups${termQuery(academicTermId)}`, options),
  confirmReview: (studentId, academicTermId, options) =>
    api.post(`/advisingSchedules/${studentId}/confirm-review`, academicTermId ? { academicTermId } : {}, options),
  downloadPdf: (kind, studentId, academicTermId, options) =>
    api.download(`/${kind === 'advising' ? 'advisingSchedules' : 'normalSchedules'}/${studentId}/download${termQuery(academicTermId)}`, options)
};
