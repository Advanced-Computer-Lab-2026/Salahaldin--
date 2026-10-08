import { api } from './api.js';

/*
 * A student's weekly schedule (req 31). Read-only. Both endpoints return the same shape (ScheduleViewService):
 *
 * GET /api/normalSchedules/:studentId                    (Normal Student: own only; Advisor, Coordinator, Administrator)
 * GET /api/advisingSchedules/:studentId                  (Advising Student: own only; Advisor, Coordinator, Administrator)
 *   optional ?academicTermId=<id>, default: the current term
 *   -> { student: { _id, fullName, studentId }, academicTerm: { _id, year, season }, status, isFinal,
 *        groupNumber (normal) | version (advising),
 *        courses: [{ course: { _id, courseCode, courseName, creditHours }, isMandatory (advising),
 *                    slots: [{ slotId, type: "Lecture" | "Tutorial" | "Lab", groupNumber, day, startTime, endTime, room }] }],
 *        totalCreditHours, weekly: { Saturday: [...slots with courseCode and courseName], ... } }
 *
 * 403 when a student asks for someone else's schedule. 404 when there is no schedule for the term, and also when an
 * Advising Student's own draft is not Ready for Student Review yet (incomplete drafts stay hidden from them).
 */
export const schedulesApi = {
  get: (kind, studentId, options) => api.get(`/${kind === 'advising' ? 'advisingSchedules' : 'normalSchedules'}/${studentId}`, options)
};
