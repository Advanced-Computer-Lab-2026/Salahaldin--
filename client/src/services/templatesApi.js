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
 */
export const templatesApi = {
  list: (academicTerm, options) => api.get(`/scheduleTemplates?academicTerm=${encodeURIComponent(academicTerm)}`, options),
  create: (body, options) => api.post('/scheduleTemplates', body, options)
};
