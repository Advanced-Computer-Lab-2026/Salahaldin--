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
 *   see coursesApi.js.
 *
 * POST /api/courseOfferings                              (req 22) -> 201 with the created offering
 *   body: { course, academicTerm, instructors: [String] (at least one), publicationStatus: "Unpublished" | "Published",
 *           eligibleGroups: [{ major, semester }] (at least one),
 *           slots: [{ type, groupNumber, day, startTime, endTime, room, maxCapacity }] (at least one) }
 *   The server sets assignedCount 0 and remainingCapacity = maxCapacity on every slot,
 *   and answers 400/409 with a readable error (e.g. room already used at that time) on a clash.
 *
 * PATCH /api/courseOfferings/:id/publish                 (req 27) -> the updated offering (same shape as GET /:id)
 *   body: { publicationStatus: "Published" | "Unpublished" }. Repeating the current status is a harmless 200.
 *   409 when unpublishing an offering that a normal student's schedule, an active or processed advising
 *   schedule, or a standard schedule template uses (the message says which).
 *
 * POST /api/courseOfferings/duplicate                    (req 24) -> 201
 *   body: { sourceYear: 2025, sourceSeason: "Winter" | "Spring" | "Summer", targetTerm: <term id> }
 *   -> { sourceTerm, targetTerm, created: [offerings, same shape as GET /:id],
 *        skipped: [{ course, courseCode, reason }], conflicts: [{ type: "Room" | "Instructor", courseCode, withCourseCode, message }] }
 *   Every copy is an Unpublished draft with no students. A course already offered in the target term is skipped.
 *   400 when the source term is not before the target term; 404 when a term is unknown or the source has no offerings.
 *
 * GET /api/courseOfferings/clashes?academicTerm=<id>     (req 24/25) -> [{ type: "Room" | "Instructor", offering,
 *   courseCode, withOffering, withCourseCode, message }]: the room and instructor clashes between a term's offerings.
 */
export const termsApi = {
  list: (options) => api.get('/academicTerms', options)
};

// The course picker of the new offering form reads the catalogue; the course API lives in coursesApi.js.
export { coursesApi } from './coursesApi.js';

export const offeringsApi = {
  list: (academicTerm, options) => api.get(`/courseOfferings?academicTerm=${encodeURIComponent(academicTerm)}`, options),
  detail: (id, options) => api.get(`/courseOfferings/${id}`, options),
  create: (body, options) => api.post('/courseOfferings', body, options),
  // req 25: only the fields that change. slots: [{ _id, ...changed fields }] edits a slot, an item without _id adds one.
  update: (id, body, options) => api.patch(`/courseOfferings/${id}`, body, options),
  // req 26: delete the whole offering -> { _id, deleted: true }, or one slot -> the updated offering.
  remove: (id, options) => api.delete(`/courseOfferings/${id}`, options),
  removeSlot: (id, slotId, options) => api.delete(`/courseOfferings/${id}?slotId=${encodeURIComponent(slotId)}`, options),
  // req 27: publish or unpublish one offering.
  setPublication: (id, publicationStatus, options) => api.patch(`/courseOfferings/${id}/publish`, { publicationStatus }, options),
  // req 24: copy every offering of a previous term into a later term, as unpublished drafts.
  duplicate: (body, options) => api.post('/courseOfferings/duplicate', body, options),
  // the room and instructor clashes between the offerings of one term
  clashes: (academicTerm, options) => api.get(`/courseOfferings/clashes?academicTerm=${encodeURIComponent(academicTerm)}`, options)
};
