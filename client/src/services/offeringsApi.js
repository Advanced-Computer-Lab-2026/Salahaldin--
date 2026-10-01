import { api } from './api.js';

/*
 * Course offerings (req 22-27) and the academic terms they belong to.
 *
 * Response shapes this client expects (inside the { success, data, error } envelope):
 *
 * GET /api/academicTerms
 *   [{ _id, year, season, termStart, termEnd }]  (termStart picks the current term as the default)
 *
 * GET /api/courseOfferings?academicTerm=<termId>        (req 23)
 *   [{ _id, publicationStatus, instructors, eligibleGroups: [{ major, semester }],
 *      course: { _id, courseCode, courseName, creditHours },
 *      academicTerm: { _id, year, season },
 *      slots: [{ _id, type, groupNumber, day, startTime, endTime, room,
 *                maxCapacity, assignedCount, remainingCapacity }] }]
 *
 * GET /api/courseOfferings/:id                          (req 23)
 *   one offering in the same shape, with every slot.
 *
 * GET /api/courses                                       (req 19, used by the req 22 course picker)
 *   [{ _id, courseCode, courseName, creditHours, facultyMajor: [String],
 *      recommendedSemester, offeringSeason: [String] }]
 *
 * POST /api/courseOfferings                              (req 22) -> 201 with the created offering
 *   body: { course, academicTerm, instructors: [String] (at least one), publicationStatus: "Unpublished" | "Published",
 *           eligibleGroups: [{ major, semester }] (at least one),
 *           slots: [{ type, groupNumber, day, startTime, endTime, room, maxCapacity }] (at least one) }
 *   The server sets assignedCount 0 and remainingCapacity = maxCapacity on every slot,
 *   and answers 400/409 with a readable error (e.g. room already used at that time) on a clash.
 */
export const termsApi = {
  list: (options) => api.get('/academicTerms', options)
};

export const coursesApi = {
  list: (options) => api.get('/courses', options)
};

export const offeringsApi = {
  list: (academicTerm, options) => api.get(`/courseOfferings?academicTerm=${encodeURIComponent(academicTerm)}`, options),
  detail: (id, options) => api.get(`/courseOfferings/${id}`, options),
  create: (body, options) => api.post('/courseOfferings', body, options)
};
