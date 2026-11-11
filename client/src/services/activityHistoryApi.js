import { api } from './api.js';

/*
 * Schedule activity history (req 123): the automatically recorded processing and reopening of advising schedules.
 * Coordinator and Administrator only. Routes are in server/routes/ActivityHistoryRoutes.js.
 *
 * GET /api/activityHistory                   (req 123, global page: every advising student)
 * GET /api/activityHistory/:studentId        (req 123, one student's history)
 *   Expected, newest first, from the ScheduleActivityHistory model:
 *   [{ _id, student: { _id, fullName, studentId }, action: "Processed" | "Reopened", scheduleVersion,
 *      performedBy: { _id, fullName, gucEmail, role }, reopeningReason, date }]
 *
 * NOTE: both handlers in ActivityHistoryController.js still answer 501 Not Implemented. The shape above follows the
 * model with `student` and `performedBy` populated; confirm it with the backend owner and adjust it here only.
 * Filters and search (req 124, 125) and export (req 126) are separate requirements.
 */
export const activityHistoryApi = {
  all: (options) => api.get('/activityHistory', options),
  forStudent: (studentId, options) => api.get(`/activityHistory/${studentId}`, options)
};
