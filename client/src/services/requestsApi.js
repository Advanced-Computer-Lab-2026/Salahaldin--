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

// req 65-69: mandatory-course removal requests (Coordinator).
export const removalRequestsApi = {
  list: (params, options) => api.get(`/mandatoryCourseRemovalRequests${toQuery(params)}`, options),
  detail: (id, options) => api.get(`/mandatoryCourseRemovalRequests/${id}`, options),
  decide: (id, body, options) => api.post(`/mandatoryCourseRemovalRequests/${id}/decide`, body, options)
};

export const extraHoursRequestsApi = {
  list: (options) => api.get('/extraHoursRequests', options),
  get: (id, options) => api.get(`/extraHoursRequests/${id}`, options),
  create: (body, options) => api.post('/extraHoursRequests', body, options),
  decide: (id, body, options) => api.post(`/extraHoursRequests/${id}/decide`, body, options),
  withdraw: (id, options) => api.post(`/extraHoursRequests/${id}/withdraw`, {}, options)
};

// req 43: advising-student slot-change requests for the Advisor (their assigned students) and the Coordinator
// (every advising student). The server part is a teammate's and still answers 501 on main; the page shows a
// "not available yet" message until it is done. Expected reply of GET /api/slotChangeRequests, newest first:
//   { requests: [{ id, status, academicTerm: { id, label } | null, course: { id, courseCode, courseName } | null,
//                  currentSlot: { type, groupNumber, day, startTime, endTime, room } | null, preferenceNote, submittedAt,
//                  updatedAt, response, student: { id, fullName, studentId, gucEmail }, advisor: { id, fullName, gucEmail } | null }],
//     total }
// Each request has the same fields as GET /api/slotChangeRequests/mine (req 41), plus student and advisor.
// req 44: ?search= matches the student ID, the student's name or the course code (case-insensitive, part of it is
// enough); total is the count without the search.
export const slotChangeReviewApi = {
  list: (params, options) => api.get(`/slotChangeRequests${toQuery(params)}`, options)
};
