/**
 * controllers/CalendarIntegrationController.js
 *
 * Request handlers for the `calendarIntegration` resource: Google Calendar
 * OAuth + sync (req 116). Each handler is wired to its method, path and role
 * guard in routes/CalendarIntegrationRoutes.js, mounted at
 * /api/calendarIntegration.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 *
 * The one exception is the OAuth callback: Google sends the BROWSER there, so a JSON error would be a blank page for
 * the student. It always ends by redirecting back to the app with ?calendar=connected|denied|error, which the schedule
 * page turns into fixed text (see client/src/services/calendarIntegrationApi.js).
 */

const crypto = require("crypto");
const config = require("../config");
const CalendarIntegration = require("../models/CalendarIntegration");
const ScheduleReadService = require("../services/ScheduleReadService");
const WorkflowStatusService = require("../services/WorkflowStatusService");
const CalendarSyncService = require("../services/CalendarSyncService");
const ExamScheduleService = require("../services/ExamScheduleService");

const STATE_MAX_AGE_MS = 10 * 60 * 1000; // the student has ten minutes on Google's page
const SCHEDULE_PAGE = { NormalStudent: "/student/schedule", AdvisingStudent: "/advising/schedule" };

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// Back to the student's own schedule page. `result` is one of our three fixed words, never anything from the request,
// and the address starts with the configured client origin, so this cannot be used as an open redirect.
function backToApp(req, res, result) {
  res.redirect(`${config.clientOrigin}${SCHEDULE_PAGE[req.user.role] || "/"}?calendar=${result}`);
}

// The `state` Google sends back must be the one this session created, once, and recently (it defends against a forged
// callback that would connect someone else's Google account to this student).
function stateIsValid(saved, received) {
  if (!saved || typeof received !== "string" || typeof saved.state !== "string") return false;
  if (Date.now() - saved.at > STATE_MAX_AGE_MS) return false;
  const a = Buffer.from(saved.state);
  const b = Buffer.from(received);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// GET /api/calendarIntegration/google/connect — req 116 — Kick off the OAuth consent flow.
// Answers { url }, Google's consent page; the page navigates there (JSON, not a 302, so a missing configuration can be
// shown on the page). A random `state` is kept in the session for the callback. 503 while the server has no Google client.
async function startGoogleOAuth(req, res) {
  const state = crypto.randomBytes(24).toString("hex");
  const url = CalendarSyncService.authUrl(state);
  req.session.calendarOAuth = { state, at: Date.now() };
  res.json({ success: true, data: { url }, error: null });
}

// GET /api/calendarIntegration/google/callback — req 116 — Exchange the code for tokens; store on CalendarIntegration.
// Google redirects the browser here with ?code&state (or ?error=access_denied when the student cancels). Whatever
// happens, the browser is sent back to the schedule page with ?calendar=connected, denied or error.
async function googleOAuthCallback(req, res) {
  const { code, state, error } = req.query;
  const saved = req.session.calendarOAuth;
  delete req.session.calendarOAuth; // a state is good for one return only

  if (error === "access_denied") return backToApp(req, res, "denied");
  if (!stateIsValid(saved, state) || typeof code !== "string" || code === "") {
    console.error("Google Calendar callback refused: missing code, or the state did not match this session");
    return backToApp(req, res, "error");
  }
  try {
    await CalendarSyncService.connect(req.user._id, code);
  } catch (failure) {
    console.error(`Google Calendar connection failed — ${failure.message}`); // the message only: never the token or the request
    return backToApp(req, res, "error");
  }
  return backToApp(req, res, "connected");
}

// GET /api/calendarIntegration/status — req 116 — Is the student's Google Calendar connected, and when was it last synced?
// { connected, provider, connectedAt, lastSyncedAt, examSyncs: [{ examPeriod, revision, syncedAt, events }] }. Never the tokens. Not connected is a normal answer (200), not a 404.
async function getStatus(req, res) {
  const integration = await CalendarIntegration.findOne({ student: req.user._id }).lean();
  res.json({ success: true, data: CalendarSyncService.status(integration), error: null });
}

// POST /api/calendarIntegration/sync — req 116 — Push the student's processed schedule as recurring calendar events.
// The current term's schedule (a normal student's assigned schedule, an advising student's PROCESSED one) becomes one
// weekly event per lecture, tutorial and lab over the teaching period, in Africa/Cairo. Syncing again replaces the
// events of the last sync. Answers { eventsCreated, removed, skipped, syncedAt, term }. Every refusal is a 409 with a message
// the page shows as it is: not connected (or access revoked on Google), no schedule yet, or the schedule is not processed.
async function syncSchedule(req, res) {
  const integration = await CalendarIntegration.findOne({ student: req.user._id });
  if (!integration) fail(409, "Connect your Google Calendar first.");

  const term = await WorkflowStatusService.getCurrentTerm();
  if (!term) fail(409, "No academic term is set up yet, so there is no schedule to sync.");
  const { schedule } = await ScheduleReadService.readForTerm(req.user._id, term._id, req.user.role);
  if (!schedule) fail(409, "You have no schedule for this term yet.");
  const student = { _id: req.user._id, fullName: req.user.fullName, studentId: req.user.studentId, role: req.user.role };
  const data = ScheduleReadService.exportData(student, term, schedule, "synced to your calendar");

  const result = await CalendarSyncService.sync(integration, data, term);
  res.json({
    success: true,
    data: { ...result, term: { id: term._id, season: term.season, year: term.year, teachingStart: term.teachingStart, teachingEnd: term.teachingEnd } },
    error: null,
  });
}

// POST /api/calendarIntegration/exams/sync — exam timetabling (step 7) — add the student's exams and second-chance
// midterms of a published exam timetable to their calendar, one event each at the session's time (Africa/Cairo).
// Body: { academicTerm?, kind? } — the current term, and its Final if published, else its Midterm, by default.
// Syncing a period again replaces only that period's events.
// 200 -> { eventsCreated, removed, skipped, syncedAt, revision, period: { _id, kind }, academicTerm }
// 400 invalid academicTerm or kind · 404 term not found · 409 not connected (or access revoked on Google), the
// timetable is not published, or the student has no exams in it.
async function syncExams(req, res) {
  const integration = await CalendarIntegration.findOne({ student: req.user._id });
  if (!integration) fail(409, "Connect your Google Calendar first.");
  const body = req.body || {};
  const student = { _id: req.user._id, fullName: req.user.fullName, studentId: req.user.studentId };
  const data = await ExamScheduleService.forStudent(student, { academicTerm: body.academicTerm, kind: body.kind }, { notPublished: 409 });
  const result = await CalendarSyncService.syncExams(integration, data);
  res.json({ success: true, data: { ...result, period: { _id: data.period._id, kind: data.period.kind }, academicTerm: data.academicTerm }, error: null });
}

// DELETE /api/calendarIntegration — req 116 — Disconnect: remove the events we created, revoke the access at Google
// (as far as Google still allows it) and forget the tokens. Safe to repeat: not connected is still 200.
async function disconnect(req, res) {
  const integration = await CalendarIntegration.findOne({ student: req.user._id });
  const result = integration ? await CalendarSyncService.disconnect(integration) : { removed: 0 };
  res.json({ success: true, data: { disconnected: true, eventsRemoved: result.removed }, error: null });
}

module.exports = {
  startGoogleOAuth,
  googleOAuthCallback,
  getStatus,
  syncSchedule,
  syncExams,
  disconnect,
};
