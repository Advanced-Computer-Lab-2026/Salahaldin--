import { api } from './api.js';

/*
 * Schedule activity history (req 123): the automatically recorded processing and reopening of advising schedules.
 * Coordinator and Administrator only. Routes are in server/routes/ActivityHistoryRoutes.js.
 *
 * GET /api/activityHistory                   (req 123, global page: every advising student)
 * GET /api/activityHistory/:studentId        (req 123, one student's history)
 *   data: { entries: [Entry] }  (a bare [Entry] array is accepted too)
 *   Entry, from the ScheduleActivityHistory model with `student` and `performedBy` populated:
 *     { _id, student: { _id, fullName, studentId }, action: "Processed" | "Reopened", scheduleVersion,
 *       performedBy: { _id, fullName, gucEmail, role }, reopeningReason, date }
 *   The page sorts entries newest first itself, so the server's order does not matter.
 *
 * NOTE: both handlers in ActivityHistoryController.js still answer 501 Not Implemented. This shape is the one to
 * agree with the backend owner (BE1). The `entries` wrapper leaves room for paging, filters and search (req 124,
 * 125) without changing the shape again. Export is req 126.
 */

// Reads the entries out of the agreed shape. Anything else is an error the page shows, never a silent empty list.
function readEntries(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.entries)) return data.entries;
  throw new Error('The server sent the history in an unexpected format, so it cannot be shown. Tell the team.');
}

export const activityHistoryApi = {
  all: (options) => api.get('/activityHistory', options).then(readEntries),
  forStudent: (studentId, options) => api.get(`/activityHistory/${studentId}`, options).then(readEntries)
};
