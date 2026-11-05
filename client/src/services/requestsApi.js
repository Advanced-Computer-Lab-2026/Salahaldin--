import { api } from './api.js';

// Builds ?a=1&b=2 from an object, skipping empty values.
function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

// req 65: mandatory-course removal requests (Coordinator).
export const removalRequestsApi = {
  list: (params, options) => api.get(`/mandatoryCourseRemovalRequests${toQuery(params)}`, options)
};

// req 43: advising-student slot-change requests. An Advisor gets their assigned students' requests,
// a Coordinator gets every request. GET /api/slotChangeRequests
//   -> { requests: [{ id, status, academicTerm: { id, label }, course: { id, courseCode, courseName },
//        currentSlot: { type, groupNumber, day, startTime, endTime, room, label }, preferenceNote, submittedAt,
//        updatedAt, response, student: { id, fullName, studentId, gucEmail }, advisor: { id, fullName, gucEmail } | null }],
//        total }   newest first.
export const slotChangeReviewApi = {
  list: (options) => api.get('/slotChangeRequests', options)
};
