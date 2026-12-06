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
 * Friends between students (Sprint 3). Normal and Advising Students only. Routes are in
 * server/routes/FriendsRoutes.js, handlers in server/controllers/FriendsController.js (all built on the server).
 *
 * Two ids, do not mix them up:
 *   row.id         the friendship or friend request: accept, decline, cancel, remove.
 *   row.friend._id the other student: schedule, compare, join-group, and the /friends/:userId page.
 *
 * row: { id, status: "Pending" | "Accepted", direction: "incoming" | "outgoing" | null,
 *        friend: { _id, fullName, studentId, major, currentSemester }, requestedAt, acceptedAt }
 *
 * GET    /api/friends                          -> { friends: [row], incoming: [row], outgoing: [row],
 *                                                  counts: { friends, incoming, outgoing } }
 *                                                 friends by name, requests newest first.
 * POST   /api/friends/requests  { to }         -> 201 { request: row, accepted: false }
 *                                                 200 { request: row, accepted: true } (they had already asked me)
 *                                                 `to` is an exact student ID or GUC email. There is no list or
 *                                                 search of students. 400 empty / too long / myself,
 *                                                 404 no such student, 409 already friends / already sent / limits.
 * POST   /api/friends/requests/:id/accept      -> { friend: row }
 * POST   /api/friends/requests/:id/decline     -> { declined: id }   (nobody is notified)
 * DELETE /api/friends/requests/:id             -> { cancelled: id }  (a request I sent; nobody is notified)
 * DELETE /api/friends/:id                      -> { removed: id }    (:id = row.id; nobody is notified)
 *
 * GET    /api/friends/:userId/schedule?academicTermId
 *   -> { friend, academicTerm: { _id, season, year }, schedule: timetable | null, reason: string | null, joinGroup }
 * GET    /api/friends/:userId/compare?academicTermId
 *   -> { academicTerm, friend, mine: timetable | null, theirs: timetable | null,
 *        shared: { classes: [{ slotId, courseCode, courseName, type, groupNumber, day, startTime, endTime, room }],
 *                  courses: [{ course, sameGroups, sharedSessions }],
 *                  freePeriods: [{ day, periods: [{ startTime, endTime }] }], daysOffTogether: [day] },
 *        joinGroup, counts: { sharedClasses, sharedCourses, freePeriods }, reasons: { mine, theirs } }
 *   timetable: { student, groupNumber (Normal only), isFinal, courses: [{ course: { _id, courseCode, courseName,
 *                creditHours }, slots: [{ slotId, type, groupNumber, day, startTime, endTime, room }] }],
 *                totalCreditHours, weekly }
 *   Without academicTermId the server uses the current term.
 * POST   /api/friends/:userId/join-group  { academicTermId? }   (Normal Students only)
 *   -> 201 { request: a swap request (as POST /api/swapRequests answers it), groupNumber, friend }
 *   joinGroup (in schedule and compare): null (Advising Students, or the friend has no group) or
 *   { groupNumber, available, requested, reason, requestId }.
 *
 * Errors: 400 bad id or input, 403 wrong role or not yours to act on, 404 "Friend not found" /
 * "Friend request not found" (also for anyone who is not a friend), 409 the message says why.
 * Every page shows the server's error text.
 */
export const friendsApi = {
  list: (options) => api.get('/friends', options),
  send: (to, options) => api.post('/friends/requests', { to }, options),
  accept: (id, options) => api.post(`/friends/requests/${encodeURIComponent(id)}/accept`, undefined, options),
  decline: (id, options) => api.post(`/friends/requests/${encodeURIComponent(id)}/decline`, undefined, options),
  cancel: (id, options) => api.delete(`/friends/requests/${encodeURIComponent(id)}`, options),
  remove: (id, options) => api.delete(`/friends/${encodeURIComponent(id)}`, options),
  schedule: (userId, params, options) => api.get(`/friends/${encodeURIComponent(userId)}/schedule${toQuery(params)}`, options),
  compare: (userId, params, options) => api.get(`/friends/${encodeURIComponent(userId)}/compare${toQuery(params)}`, options),
  joinGroup: (userId, academicTermId, options) =>
    api.post(`/friends/${encodeURIComponent(userId)}/join-group`, academicTermId ? { academicTermId } : undefined, options)
};
