import { api } from './api.js';

/*
 * Standard schedule templates for normal students (req 28-30), served by
 * server/controllers/ScheduleTemplatesController.js. Coordinator only (Administrator: read-only).
 *
 * GET /api/scheduleTemplates?academicTerm=<termId>      (list, needed by req 28-30)
 *   { academicTerm: { _id, year, season },
 *     templates: [{ _id, major, semester, groupNumber,
 *                   courses: [{ course: { _id, courseCode, courseName, creditHours }, groups: { lecture, tutorial, lab } }],
 *                   totalCreditHours, assignedStudents, updatedAt }] }
 *
 * POST /api/scheduleTemplates                            (req 28) -> 201 with the template plus warnings: [String]
 *   body: { academicTerm, major: "CS" | "DMET", semester: 1-10, groupNumber: 1-99,
 *           courses: [{ offering, lectureGroup, tutorialGroup, labGroup }] }  (only the types the offering has)
 *   400 lists every problem in one message (unpublished offering, not open to the group, clash...).
 *   409 when the term already has a template for that major, semester and group.
 *
 * GET /api/scheduleTemplates/:id                         (needed by req 29-30)
 *   { _id, academicTerm: { _id, year, season }, major, semester, groupNumber,
 *     courses: [{ course, offering: <offering id>, groups: { lecture, tutorial, lab }, slots }],
 *     totalCreditHours, weekly, assignedStudents, createdAt, updatedAt }
 *
 * PATCH /api/scheduleTemplates/:id                       (req 29) -> 200 with the template plus warnings: [String]
 *   body: any of the POST fields; only the ones sent change. `courses`, when sent, is the full new list.
 *   The result is checked like a new template. 409 when students are assigned and the term, major,
 *   semester or group number changes (its courses can still change), or when the group already exists.
 *
 * POST /api/scheduleTemplates/:id/assign-students       (req 30)
 *   body: { students: [<user id> or GUC student ID like "53-11010"] }  (at most 300)
 *   Each student's schedule for the template's term becomes a copy of the template, all or nothing.
 *   200 -> { template, results: [{ student: { _id, fullName, studentId },
 *            action: "assigned" | "reassigned" | "refreshed" | "unchanged", fromGroup }], assignedStudents }
 *   400 lists every student who can't join. 409 -> the template is out of date, or not enough seats.
 */
export const templatesApi = {
  list: (academicTerm, options) => api.get(`/scheduleTemplates?academicTerm=${encodeURIComponent(academicTerm)}`, options),
  detail: (id, options) => api.get(`/scheduleTemplates/${id}`, options),
  create: (body, options) => api.post('/scheduleTemplates', body, options),
  update: (id, body, options) => api.patch(`/scheduleTemplates/${id}`, body, options),
  assignStudents: (id, students, options) => api.post(`/scheduleTemplates/${id}/assign-students`, { students }, options)
};
