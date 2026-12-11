import { api } from './api.js';

/*
 * A student's own exams (exam timetabling, screen 7), for Normal and Advising Students. Routes are in
 * server/routes/ExamSchedulesRoutes.js and server/routes/CalendarIntegrationRoutes.js.
 *
 * GET /api/examSchedules/mine?academicTerm=&kind=Midterm|Final
 *   academicTerm defaults to the current term; kind to the Final if it is published, else the Midterm.
 *   -> { student, academicTerm: { _id, season, year, label }, period: { _id, kind, startDate, endDate, publishedAt,
 *        revision }, exams: [{ examId, type: "Exam", label, course: { courseCode, courseName }, date, weekday, session,
 *        startTime, endTime, rooms: [code], secondChance: { session, label, startTime, endTime, rooms } | null,
 *        flags: { clash, overloadDay } }],
 *        summary: { exams, secondChance, clashes, overloadDays } }   sorted by date, then time. secondChance: when the
 *        final's second-chance midterm is (Winter and Spring Finals), for a student who missed that midterm.
 *   404 "Exam timetable not published yet" (show an empty state, not an error) · 400 bad academicTerm or kind.
 * GET /api/examSchedules/mine/download?academicTerm=&kind=   the same list as a PDF.
 * POST /api/calendarIntegration/exams/sync { academicTerm?, kind? }
 *   -> { eventsCreated, removed, skipped, syncedAt, revision, period: { _id, kind }, academicTerm }. One event per
 *   sitting; syncing again replaces that period's events only. 409 not connected, not published, or no exams.
 * GET /api/calendarIntegration/status -> { connected, connectedAt, lastSyncedAt, examSyncs: [{ examPeriod, revision,
 *   syncedAt, events }] }
 */
const query = (params) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  return q.toString() ? `?${q}` : '';
};

export const examSchedulesApi = {
  mine: (filter = {}, options) => api.get(`/examSchedules/mine${query(filter)}`, options),
  download: (filter = {}, options) => api.download(`/examSchedules/mine/download${query(filter)}`, options),
  syncToCalendar: (body = {}, options) => api.post('/calendarIntegration/exams/sync', body, options),
  calendarStatus: (options) => api.get('/calendarIntegration/status', options)
};
