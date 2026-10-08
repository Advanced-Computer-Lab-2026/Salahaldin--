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
 */
const termQuery = (academicTermId) => (academicTermId ? `?academicTermId=${encodeURIComponent(academicTermId)}` : '');

export const schedulesApi = {
  normal: (studentId, academicTermId, options) => api.get(`/normalSchedules/${studentId}${termQuery(academicTermId)}`, options),
  advising: (studentId, academicTermId, options) => api.get(`/advisingSchedules/${studentId}${termQuery(academicTermId)}`, options)
};
