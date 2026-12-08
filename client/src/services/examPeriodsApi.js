import { api } from './api.js';

/*
 * Exam periods (exam timetabling, req TBD (exams)). Routes are in server/routes/ExamPeriodsRoutes.js, handlers in
 * server/controllers/ExamPeriodsController.js, rules in server/services/ExamPeriodService.js.
 * Dates are "YYYY-MM-DD" (the Cairo calendar day), times "HH:mm".
 *
 * GET /api/examPeriods/defaults?academicTerm=&kind=   (Administrator) what the create form starts from:
 *   { academicTerm: { _id, year, season, label }, allowedKinds, existingKinds, kind, sessions, maxExamsPerDay,
 *     hasSecondChance }   sessions / hasSecondChance are null without kind. 400 Midterm for a Summer term.
 * GET /api/examPeriods?academicTerm=                  newest term first, Midterm before Final: [Period]
 * GET /api/examPeriods/:id                            Period + examDays [{ date, weekday }]
 *   Period: { _id, academicTerm: { _id, year, season, label }, kind, startDate, endDate,
 *     excludedDates: [{ date, weekday, label }], sessions: [{ label, kind: "Exam" | "SecondChance", startTime, endTime }],
 *     maxExamsPerDay, hasSecondChance, status: "Draft" | "Generated" | "Published", revision, generatedAt, publishedAt,
 *     generationStats, examCounts: { total, scheduled, unplaced, noExam }, createdAt, updatedAt }
 * POST /api/examPeriods  { academicTerm, kind, startDate, endDate, excludedDates?: [{ date, label }], sessions?,
 *   maxExamsPerDay? } -> 201 Period. Adds an Unplaced exam for every published offering of the term.
 *   400 every problem in one message · 404 term · 409 the term already has a period of that kind.
 * PATCH /api/examPeriods/:id  any of { startDate, endDate, excludedDates, sessions, maxExamsPerDay } + confirm?
 *   409 without confirm: true when the period is Published (it goes back to Generated), or when scheduled exams sit on
 *   a day or in a session the change removes (they become Unplaced).
 * DELETE /api/examPeriods/:id   Draft only (409 otherwise); deletes its exams -> { id }
 */
const query = (params) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  return q.toString() ? `?${q}` : '';
};

export const examPeriodsApi = {
  defaults: (academicTerm, kind, options) => api.get(`/examPeriods/defaults${query({ academicTerm, kind })}`, options),
  list: (academicTerm, options) => api.get(`/examPeriods${query({ academicTerm })}`, options),
  get: (id, options) => api.get(`/examPeriods/${id}`, options),
  create: (body, options) => api.post('/examPeriods', body, options),
  update: (id, changes, options) => api.patch(`/examPeriods/${id}`, changes, options),
  remove: (id, options) => api.delete(`/examPeriods/${id}`, options)
};
