import { api } from './api.js';

/*
 * Slot-change requests of an Advising Student (req 40-41). Routes are in server/routes/SlotChangeRequestsRoutes.js.
 *
 * POST /api/slotChangeRequests                            (req 40, Advising Student)
 *   body: { courseId, type: "Lecture" | "Tutorial" | "Lab", slotId, preferenceNote? (up to 500 characters),
 *           academicTermId? (default: the current term) }
 *   -> 201 { id, status: "Pending", academicTerm: { id, label }, course: { id, courseCode, courseName },
 *            currentSlot: { offering, slotId, type, groupNumber, day, startTime, endTime, room, label },
 *            preferenceNote, submittedAt, updatedAt, response: null }
 *   400 invalid body or the slot is not the student's. 404 no schedule in the term.
 *   409 the schedule is not Ready for Student Review, the advising deadline has passed, or the slot already has a
 *   Pending request.
 *
 * GET /api/slotChangeRequests/mine?status=&academicTermId=   (req 41, Advising Student)
 *   -> { requests: [same shape as above, response filled once answered], counts: { Pending, Approved, Rejected, Withdrawn } }
 */
function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const slotChangeRequestsApi = {
  create: (body, options) => api.post('/slotChangeRequests', body, options),
  mine: (params, options) => api.get(`/slotChangeRequests/mine${toQuery(params)}`, options),
  withdraw: (id, options) => api.delete(`/slotChangeRequests/${encodeURIComponent(id)}`, options)
};
