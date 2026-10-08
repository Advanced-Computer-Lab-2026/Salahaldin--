import { api } from './api.js';

/*
 * Academic terms (req 16-17). Only the Administrator creates or changes them; every logged-in user may list them.
 *
 * Response shapes this client expects (inside the { success, data, error } envelope):
 *
 * GET /api/academicTerms                                 (no req #)
 *   [{ _id, year: 2026, season: "Winter" | "Spring" | "Summer", termStart, termEnd, teachingStart, teachingEnd,
 *      advisingDeadline, normalSwapDeadline, createdAt, updatedAt }]
 *   newest term first. Dates are ISO strings.
 *
 * POST /api/academicTerms                                (req 16) -> 201 with the created term
 *   body: { year, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline }
 *   dates as ISO strings, e.g. "2027-02-06T00:00:00.000Z".
 *
 * PATCH /api/academicTerms/:id                           (req 17) -> the updated term
 *   body: only the fields that changed, same names as POST.
 *
 * Errors: 400 names the first problem (a missing field or a date out of order). 409 means that season and year
 * already has a term.
 */
export const academicTermsApi = {
  list: (options) => api.get('/academicTerms', options),
  create: (body, options) => api.post('/academicTerms', body, options),
  update: (id, body, options) => api.patch(`/academicTerms/${id}`, body, options)
};
