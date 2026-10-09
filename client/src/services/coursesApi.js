import { api } from './api.js';

/*
 * The course catalogue (req 18-21). Only the Administrator changes it; Coordinators and Advisors may read it.
 *
 * Response shapes this client expects (inside the { success, data, error } envelope):
 *
 * GET /api/courses                                       (req 19)
 *   [{ _id, courseCode: "CSEN 501", courseName, creditHours, courseType: "Core" | "Elective" | "Huma",
 *      facultyMajor: ["CS", "DMET"], recommendedSemester: 1-10, offeringSeason: ["Winter", "Spring", "Summer"],
 *      prerequisites: [{ _id, courseCode, courseName }], createdAt, updatedAt }]
 *   sorted by recommended semester, then course code.
 *
 * GET /api/courses/:id                                   (req 19) -> one course in the same shape
 *
 * POST /api/courses                                      (req 18) -> 201 with the created course
 *   body: { courseCode, courseName, creditHours, courseType, facultyMajor, recommendedSemester,
 *           offeringSeason, prerequisites: [course codes] }
 *
 * PATCH /api/courses/:id                                 (req 20) -> the updated course
 *   body: only the fields that changed, same names as POST.
 *
 * DELETE /api/courses/:id                                (req 21) -> { id, courseCode, courseName }
 *
 * POST /api/courses/import                               (req 128) -> { created, updated, courses: [same shape as GET] }
 *   body: { csv: "<the file's text>" }. Header row with courseCode, courseName, creditHours, courseType, facultyMajor,
 *   recommendedSemester, offeringSeason, prerequisites (any order; ; separates several values in one cell).
 *   All or nothing: 400 lists every problem as "Row N: ..." and nothing is imported.
 *
 * Errors: 400 lists every problem in one message. 409 means the course code is already used (create, update)
 * or the course is still used by other records (delete; the message says where).
 */
export const coursesApi = {
  list: (options) => api.get('/courses', options),
  detail: (id, options) => api.get(`/courses/${id}`, options),
  create: (body, options) => api.post('/courses', body, options),
  update: (id, body, options) => api.patch(`/courses/${id}`, body, options),
  remove: (id, options) => api.delete(`/courses/${id}`, options),
  importCsv: (csv, options) => api.post('/courses/import', { csv }, options)
};
