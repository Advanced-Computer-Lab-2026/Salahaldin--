import { api } from './api.js';

function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

/*
 * Whole-schedule swap requests of a Normal Student (req 35-39). Routes are in server/routes/SwapRequestsRoutes.js.
 *
 * GET /api/swapRequests/mine   (req 38, Normal Student: own only)
 *   Not built on the server yet: the handler answers 501 "Not implemented". The page shows "not available yet"
 *   until it is. Expected answer (each request in the same shape as SwapRequestService.requestView, which
 *   POST /api/swapRequests already returns):
 *   -> { requests: [{ id, status: "Open" | "Completed" | "Withdrawn" | "Expired",
 *                     academicTerm: { id, label },
 *                     groupNumberAtSubmission,      // the requester's group when they submitted
 *                     courseCodeSet: [courseCode],   // the requester's courses when they submitted
 *                     desiredGroupNumbers: [groupNumber],
 *                     completedGroupNumber,          // the group the requester moved into (null until Completed)
 *                     role?: "requester" | "completer", // "completer" for a request the viewer completed (req 37);
 *                                                    // left out = "requester"
 *                     submittedAt, updatedAt,
 *                     completedAt? }] }                  // when the swap happened; the page shows it as "Completed on"
 *                                                    // for a request the viewer completed (falls back to updatedAt)
 *   Every term, the requests the student submitted and the ones they completed for another student. The other
 *   student's identity is never sent (as in req 36). The page sorts newest first itself.
 *
 * DELETE /api/swapRequests/:id   (req 39, Normal Student: own Open request only)
 *   Not built on the server yet: the handler answers 501 "Not implemented". The withdraw window then says
 *   "not available yet" and nothing changes. Expected:
 *   -> 200 { the request in the same shape as above, status: "Withdrawn", updatedAt }
 *   -> 404 when the request does not exist or is not the student's own
 *   -> 409 when it is no longer Open ("A completed, withdrawn or expired request cannot be withdrawn.")
 *   The page also blocks Completed, Withdrawn and Expired requests before sending anything.
 *
 * GET /api/swapRequests/open   (req 36, Normal Student; built on the server)
 *   Optional ?academicTermId=<id> (default: the current term).
 *   -> { academicTerm: { id, label }, deadline: { date: "YYYY-MM-DD" | null, passed }, myGroup,
 *        requests: [{ id, submittedAt, requesterGroup, desiredGroupNumbers: [groupNumber],
 *                     schedule: { groupNumber, courses: [{ course: { courseCode, courseName, creditHours },
 *                                 slots: [{ slotId, type, groupNumber, day, startTime, endTime, room }] }],
 *                                 totalCreditHours, weekly } }],
 *        total, reason }   (reason: why the list is empty because of the deadline, else null)
 *   -> 404 when the student has no schedule in that term.
 *   The requester's identity is never sent.
 *
 * POST /api/swapRequests/:id/complete   (req 37, Normal Student)
 *   Built on the server (#202). No body:
 *   -> 200 { request: the request in the same shape as GET /mine, status: "Completed", completedGroupNumber,
 *            myGroup }   // myGroup: the viewer's new group (the requester's old group)
 *   -> 404 when the request does not exist or the viewer can't see it (as in GET /open)
 *   -> 409 when it can no longer be completed: the server checks again, just before completing, the deadline,
 *          that it is still Open, that the viewer's group is one of its desired groups, the exact same course
 *          codes, the same term and both processed schedules; and only the first valid completion succeeds.
 *          The error text says which check failed. Nothing is changed on a 409.
 *   On 200 both students' groups and every lecture, tutorial and lab slot have been exchanged in one step;
 *   neither student's subjects change.
 *
 * GET /api/swapRequests/form   (req 35, Normal Student; built on the server)
 *   -> { academicTerm: { id, label }, deadline: { date, passed }, currentGroup, currentSchedule,
 *        eligibleGroups: [groupNumber], activeRequest: request | null, canSubmit, reason }
 *   -> 404 when the student has no schedule.
 *
 * POST /api/swapRequests   (req 35, Normal Student; built on the server)
 *   body: { desiredGroupNumbers: [groupNumber, ...] }
 *   -> 201 the request (+ currentSchedule). 400 bad body, own group or a group that is not eligible. 404 no schedule.
 *   409 deadline passed or not set, an active request exists, or no eligible group.
 *
 * GET /api/swapRequests/mine and DELETE /api/swapRequests/:id are still 501 on the server.
 */
export const swapRequestsApi = {
  form: (params, options) => api.get(`/swapRequests/form${toQuery(params)}`, options),
  create: (body, options) => api.post('/swapRequests', body, options),
  mine: (options) => api.get('/swapRequests/mine', options),
  withdraw: (id, options) => api.delete(`/swapRequests/${encodeURIComponent(id)}`, options),
  open: (options) => api.get('/swapRequests/open', options),
  complete: (id, options) => api.post(`/swapRequests/${encodeURIComponent(id)}/complete`, undefined, options)
};
