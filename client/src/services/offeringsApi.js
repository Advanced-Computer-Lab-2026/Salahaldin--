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
 */
export const termsApi = {
  list: (options) => api.get('/academicTerms', options)
};

export const offeringsApi = {
  list: (academicTerm, options) => api.get(`/courseOfferings?academicTerm=${encodeURIComponent(academicTerm)}`, options),
  detail: (id, options) => api.get(`/courseOfferings/${id}`, options)
};
