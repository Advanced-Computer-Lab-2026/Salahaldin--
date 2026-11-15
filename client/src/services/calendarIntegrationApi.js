import { api } from './api.js';

/*
 * Google Calendar connection and sync (req 116), for Normal and Advising Students. Routes are in
 * server/routes/CalendarIntegrationRoutes.js. The student signs in on Google's own consent page (OAuth), so this app
 * never asks for, sees or stores the calendar password; the server keeps only the tokens.
 *
 * GET /api/calendarIntegration/google/connect
 *   -> { url }: Google's consent page. The page then navigates there (a JSON answer, not a 302, so a missing
 *   configuration or a 501 can be shown on the page instead of a blank error screen).
 *
 * GET /api/calendarIntegration/google/callback          (Google redirects here, not the client)
 *   The server stores the tokens, then redirects the browser back to the student's own schedule page
 *   (/student/schedule or /advising/schedule, from the role) with ?calendar=connected, ?calendar=denied when the
 *   student cancels on Google (error=access_denied), or ?calendar=error for anything else. The page shows its own
 *   fixed text for each, never text from the address (a link could carry any message); log the details on the server.
 *
 * GET /api/calendarIntegration/status                   (PROPOSED: not in the routes yet)
 *   -> { connected: boolean, provider: "Google", connectedAt, lastSyncedAt }. Without it (404/501) the page still
 *   works: it offers Connect and Sync, and Sync says when the account is not connected.
 *
 * POST /api/calendarIntegration/sync
 *   -> { eventsCreated, syncedAt }. One weekly recurring event per lecture, tutorial and lab, from the first to the
 *   last teaching day of the term, in the university timezone (Africa/Cairo), with the course code and name, slot
 *   type, time, room and instructor when known. Syncing again replaces the events it created before (no duplicates).
 *   409 when the account is not connected (or Google access was revoked: connect again), or the schedule is not
 *   processed yet; the message is shown as is.
 */
export const calendarIntegrationApi = {
  status: (options) => api.get('/calendarIntegration/status', options),
  connectUrl: (options) => api.get('/calendarIntegration/google/connect', options),
  sync: (options) => api.post('/calendarIntegration/sync', undefined, options)
};

// The only place the Connect button may send the browser: Google's own sign-in and consent page.
export function isGoogleConsentUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'accounts.google.com';
  } catch {
    return false;
  }
}
