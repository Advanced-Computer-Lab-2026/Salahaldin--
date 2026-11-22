import { api } from './api.js';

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
 */
export const swapRequestsApi = {
  mine: (options) => api.get('/swapRequests/mine', options)
};
