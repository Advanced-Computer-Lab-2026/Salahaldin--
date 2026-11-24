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
  // req 97: GET /api/extraHoursRequests/mine/history (Advising Student, own records only), newest first:
  //   { studentId, records: [{ id, requestId, settlementOption ("Pay Now" | "Next Installment"), method ("Wallet" |
  //     "Gateway" | "Deferred"), status ("Pending" | "Paid" | "Deferred" | "Failed" | "Cancelled" | "Refunded"), amount,
  //     transactionReference, deferredChargeReference, installmentLabel, createdAt, updatedAt, reversedAt }] }
  //   One record per payment attempt or deferred charge; the option comes from that record's method.
  myHistory: (options) => api.get('/extraHoursRequests/mine/history', options),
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
 *   Built by server/services/ExtraHoursStatusHistoryService.js (PR #174). Reply:
 *   { requestId, coordinatorDecision, settlementOption, settlementStatus, historyComplete, events: [Event],
 *     settlements: [Settlement] }
 *   Event (ExtraHoursRequest.events, appended at each step): { action, actor, at, coordinatorDecision?,
 *     settlementStatus?, settlementOption?, note? }. action is e.g. "Submitted", "Approved", "Rejected", "Withdrawn",
 *     "Payment choice confirmed", "Wallet payment succeeded", "Charge deferred"; the other fields are the request's
 *     state after that step. actor should be populated as { fullName, role }: a bare id shows no name.
 *   Settlement (every payment attempt or deferred charge, oldest first): { method ("Wallet" | "Gateway" | "Deferred"),
 *     status ("Pending" | "Paid" | "Deferred" | "Failed" | "Cancelled" | "Refunded"), amount, transactionReference,
 *     deferredChargeReference, installmentLabel, createdAt, updatedAt, reversedAt }
 *   historyComplete is false when the request has no "Submitted" event: steps from before events were recorded are
 *   missing, so the page says the history is incomplete instead of passing a partial list off as the whole one.
 */

// req 43: advising-student slot-change requests for the Advisor (their assigned students) and the Coordinator
// (every advising student). The server part is a teammate's and still answers 501 on main; the page shows a
// "not available yet" message until it is done. Expected reply of GET /api/slotChangeRequests, newest first:
//   { requests: [{ id, status, academicTerm: { id, label } | null, course: { id, courseCode, courseName } | null,
//                  currentSlot: { type, groupNumber, day, startTime, endTime, room } | null, preferenceNote, submittedAt,
//                  updatedAt, response, student: { id, fullName, studentId, gucEmail }, advisor: { id, fullName, gucEmail } | null }],
//     total }
// Each request has the same fields as GET /api/slotChangeRequests/mine (req 41), plus student and advisor.
//
// req 47: GET /api/slotChangeRequests/:id/alternatives (Advisor: own students only, Coordinator: any), Pending only.
//   -> { request: { id, status, preferenceNote, submittedAt }, student: { id, fullName, studentId },
//        academicTerm: { id, label } | null, course: { id, courseCode, courseName }, type,
//        current: group, alternatives: [group], summary: { alternatives, available } }
//   group: { type, groupNumber, lectureGroup?, sessions: [{ slotId, day, startTime, endTime, room, maxCapacity,
//            assignedCount, remainingCapacity }], remainingCapacity (the fullest session), isFull, isAssigned,
//            clashes: [{ courseId, courseCode, type, groupNumber, day, startTime, endTime }],
//            attachedGroups (alternatives only: [{ type, groupNumber }]), isAvailable (alternatives only) }
//   400 bad id. 404 not found, or not this Advisor's student. 409 not Pending, or the slot left the schedule.
export const slotChangeReviewApi = {
  list: (options) => api.get('/slotChangeRequests', options),
  get: (id, options) => api.get(`/slotChangeRequests/${encodeURIComponent(id)}`, options),
  decide: (id, body, options) => api.post(`/slotChangeRequests/${encodeURIComponent(id)}/decide`, body, options),
  alternatives: (id, options) => api.get(`/slotChangeRequests/${encodeURIComponent(id)}/alternatives`, options)
};
