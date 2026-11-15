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
 * req 124: both take the same optional filters as query parameters, combined (all must match):
 *   action=Processed|Reopened   from=YYYY-MM-DD   to=YYYY-MM-DD
 *   A plain date is a whole Cairo day, and both ends are included. 400 when from is after to (the page checks first).
 * req 125: search=<text> (at most 100 characters) keeps the entries whose student ID, or whose staff member's full
 *   name or GUC email, contains the text, ignoring case. It combines with the filters. No match is an empty list.
 *
 * GET /api/activityHistory/export                     (req 126)
 *   The same action, from, to and search, plus studentId=<id> for one student's history -> a PDF of exactly those
 *   entries (times in Cairo), sent as a download.
 */

// The filters and search the history understands (req 124, 125). Empty values are left out, so "none" sends nothing.
const FILTER_KEYS = ['action', 'from', 'to', 'search'];
export const SEARCH_MAX = 100;
function withFilters(path, filters = {}, keys = FILTER_KEYS) {
  const query = new URLSearchParams();
  keys.forEach((key) => {
    if (filters[key]) query.set(key, filters[key]);
  });
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

// Reads the entries out of the agreed shape. Anything else is an error the page shows, never a silent empty list.
function readEntries(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.entries)) return data.entries;
  throw new Error('The server sent the history in an unexpected format, so it cannot be shown. Tell the team.');
}

export const activityHistoryApi = {
  all: (filters, options) => api.get(withFilters('/activityHistory', filters), options).then(readEntries),
  forStudent: (studentId, filters, options) => api.get(withFilters(`/activityHistory/${studentId}`, filters), options).then(readEntries),
  // req 126: the PDF of what the page shows. studentId is only set on a student's own history tab.
  exportPdf: (filters, studentId, options) =>
    api.download(withFilters('/activityHistory/export', { ...filters, studentId }, [...FILTER_KEYS, 'studentId']), options)
};
