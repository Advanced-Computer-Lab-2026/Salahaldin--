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
  withdraw: (id, options) => api.post(`/extraHoursRequests/${id}/withdraw`, {}, options),
  mine: (options) => api.get('/extraHoursRequests/mine', options),
  choosePayment: (id, option, options) => api.post(`/extraHoursRequests/${id}/payment-choice`, { option }, options),
  pay: (id, method, options) => api.post(`/extraHoursRequests/${id}/pay`, { method }, options),
  defer: (id, options) => api.post(`/extraHoursRequests/${id}/defer`, {}, options),
  retry: (id, options) => api.post(`/extraHoursRequests/${id}/retry`, {}, options),
  receipt: (id, options) => api.download(`/extraHoursRequests/${id}/receipt`, options),
  statusHistory: (id, options) => api.get(`/extraHoursRequests/${id}/status`, options)
};

/*
 * req 95: the status and decision history of one extra-hours request (ExtraHoursStatusHistory).
 * GET /api/extraHoursRequests/:id/status   Advising Student (own), Advisor (own student's), Coordinator
 *   The handler still answers 501 on main; the page says "not available yet" until it is built. Expected reply:
 *   { coordinatorDecision, settlementStatus, events: [Event] }   (the page orders events oldest first itself)
 *   Event: { at, status, by: { fullName, role } | null, note?, method?, amount?, reference? }
 *     status: a decision ("Pending" = requested, "Approved", "Rejected", "Withdrawn") or a settlement status
 *     ("Awaiting Payment Choice", "Paid", "Deferred to Next Installment", "Failed", "Cancelled", "Refunded").
 *   Nothing is stored as a log yet: the server can build it from the request (createdAt + requestedBy, respondedAt +
 *   respondedBy + responseNote) and its ExtraHoursSettlement rows (each attempt's createdAt, method, amount,
 *   transaction or deferred-charge reference, status; reversedAt + reversedBy for a refund or cancellation).
 */

// req 43: advising-student slot-change requests for the Advisor (their assigned students) and the Coordinator
// (every advising student). The server part is a teammate's and still answers 501 on main; the page shows a
// "not available yet" message until it is done. Expected reply of GET /api/slotChangeRequests, newest first:
//   { requests: [{ id, status, academicTerm: { id, label } | null, course: { id, courseCode, courseName } | null,
//                  currentSlot: { type, groupNumber, day, startTime, endTime, room } | null, preferenceNote, submittedAt,
//                  updatedAt, response, student: { id, fullName, studentId, gucEmail }, advisor: { id, fullName, gucEmail } | null }],
//     total }
// Each request has the same fields as GET /api/slotChangeRequests/mine (req 41), plus student and advisor.
export const slotChangeReviewApi = {
  list: (options) => api.get('/slotChangeRequests', options)
};
