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
  remove: (id, options) => api.delete(`/examPeriods/${id}`, options),

  /*
   * Screen 3, the timetable (Administrator, Coordinator).
   * GET /:id/timetable?major=&semester= -> { period: { _id, kind, status, revision, startDate, endDate, maxExamsPerDay,
   *     academicTerm: { _id, season, year, label }, sessions }, summary: { clashes, overloads, backToBack,
   *     secondChanceLoad, unplaced, seatShortfalls }, days: [{ date, weekday, holiday, sessions: [{ session, kind,
   *     seatsUsed, seatsAvailable, items: [{ type: "Exam" | "SecondChance", examId, course, groups: [{ major, semester,
   *     label }], studentCount, pinned?, rooms: [{ room: { _id, code, building }, seats }], issues? }] }] }],
   *     unplaced: [{ _id, course, groups, studentCount, unplacedReason }], noExam: [{ _id, course, groups }] }
   *   Fridays are left out of days; holidays have a label and no sessions. The filter keeps items with a matching group.
   * GET /:id/timetable/download?major=&semester=  the timetable as a PDF
   * POST /:id/generate { keepPinned?, confirm? } (Administrator) -> { period, stats: { placed, unplaced, clashes,
   *     overloads, backToBack, noExam, pinnedKept, seatShortfalls, examsAdded, examsRemoved } }; 409 Published without confirm
   * POST /:id/publish { confirm? } (Administrator) -> { period, notified }; 409 Draft, already Published, or unplaced
   *     exams without confirm
   * PATCH /:id/exams/:examId/status { status: "NoExam" | "Unplaced", confirm? } (Administrator) -> the exam;
   *     409 Published without confirm, or NoExam while students are on its second-chance list
   */
  timetable: (id, options) => api.get(`/examPeriods/${id}/timetable`, options),
  downloadTimetable: (id, filter = {}, options) => api.download(`/examPeriods/${id}/timetable/download${query(filter)}`, options),
  generate: (id, body = {}, options) => api.post(`/examPeriods/${id}/generate`, body, options),
  publish: (id, body = {}, options) => api.post(`/examPeriods/${id}/publish`, body, options),
  setExamStatus: (id, examId, body, options) => api.patch(`/examPeriods/${id}/exams/${examId}/status`, body, options),

  /*
   * Screen 4, the clash report (Administrator, Coordinator). Computed live from the current enrolments.
   * GET /:id/clashes?type=clash|overload|backToBack|secondChanceLoad|unplaced|seats (no type: every list) ->
   *   { summary: { clashes, overloads, backToBack, secondChanceLoad, unplaced, seatShortfalls, rostersChangedSinceGeneration },
   *     clashes: [{ student: { _id, fullName, studentId }, date, session, exams: [{ _id, courseCode, type }] }],
   *     overloads / backToBack: [{ student, date, exams }], secondChanceLoad: [{ student, date, sittings: [{ _id, courseCode, type }] }],
   *     unplaced: [{ _id, courseCode, unplacedReason }], seatShortfalls: [{ date, session, needed, available }] }
   */
  clashes: (id, options) => api.get(`/examPeriods/${id}/clashes`, options),

  /*
   * Screen 5, move an exam (Coordinator moves; both roles read the options and the history).
   * GET /:id/exams?status= -> [{ _id, course, groups, status, date, weekday, session, startTime, endTime, rooms, studentCount,
   *     unplacedReason, pinned, secondChanceCount }]
   * GET /:id/exams/:examId/options -> { exam: { _id, courseCode, courseName, status, date, session, startTime, pinned,
   *     studentCount, secondChanceCount }, options: [{ date, weekday, session, startTime, endTime, secondChanceSession,
   *     isCurrent, clashes, newClashes, resolvedClashes, overloads, newOverloads, resolvedOverloads, newBackToBack,
   *     resolvedBackToBack, newSecondChanceLoad, roomFit, seatsFree }] }   400 for a NoExam exam.
   * GET /:id/exams/:examId/preview?date=&session= -> { exam, option, affectedStudents: [{ _id, fullName, studentId,
   *     issues: ["clash" | "overload" | "backToBack" | "secondChanceLoad"] }], affectedCount }   (at most 100 named)
   * PATCH /:id/exams/:examId { date, session, reason, confirm? } (Coordinator) -> { exam, impact }
   *   409 { data: { impact } } new clashes / overloads / not enough seats without confirm: true; 409 someone else moved it.
   * GET /:id/exams/:examId/history -> [{ _id, by: { _id, fullName }, from, to: { date, weekday, session, startTime, endTime,
   *     rooms: [code] }, impact, confirmed, reason, createdAt }] newest first; from is null when it was unplaced.
   */
  exams: (id, status, options) => api.get(`/examPeriods/${id}/exams${query({ status })}`, options),
  moveOptions: (id, examId, options) => api.get(`/examPeriods/${id}/exams/${examId}/options`, options),
  previewMove: (id, examId, date, session, options) => api.get(`/examPeriods/${id}/exams/${examId}/preview${query({ date, session: String(session) })}`, options),
  move: (id, examId, body, options) => api.patch(`/examPeriods/${id}/exams/${examId}`, body, options),
  history: (id, examId, options) => api.get(`/examPeriods/${id}/exams/${examId}/history`, options),

  /*
   * Screen 6, the second-chance list of one exam (Coordinator, Administrator). Winter / Spring Final periods only.
   * GET /:id/exams/:examId/secondChance -> { examId, course: { _id, courseCode, courseName }, finalStatus, date, weekday,
   *     session, label, startTime, endTime, rooms: [{ room: { _id, code, building }, seats }], students: [{ _id, fullName,
   *     studentId, reason, addedAt, addedBy: { _id, fullName } }] }   date..endTime are null while the final is not placed
   *     or nobody is on the list.
   * POST /:id/exams/:examId/secondChance { student: <user id>, reason? (200 chars) } -> as GET
   *   400 not a Winter/Spring Final, a NoExam course, not a student, not enrolled in the course · 404 · 409 already on it
   * DELETE /:id/exams/:examId/secondChance/:studentId -> as GET · 404 not on the list
   */
  secondChance: (id, examId, options) => api.get(`/examPeriods/${id}/exams/${examId}/secondChance`, options),
  addSecondChance: (id, examId, body, options) => api.post(`/examPeriods/${id}/exams/${examId}/secondChance`, body, options),
  removeSecondChance: (id, examId, studentId, options) => api.delete(`/examPeriods/${id}/exams/${examId}/secondChance/${studentId}`, options)
};
