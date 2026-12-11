/**
 * services/CalendarSyncService.js
 *
 * Google Calendar OAuth (googleapis) + creates recurring events for a
 * student's processed schedule (req 116). Must never store the user's
 * calendar password — tokens only.
 *
 * Deliverable: export what CalendarIntegrationController needs: the consent
 * URL and the code-for-token exchange (config.googleClientId /
 * googleClientSecret / googleRedirectUri), plus a sync function. Per req
 * 116, events recur over the teaching period in the university timezone and
 * carry course code and name, slot type, time, room and instructor when
 * available.
 *
 * How it works:
 *   - The student signs in on Google's own page (OAuth). Only the minimal scope calendar.events is asked for, and
 *     offline access, so Google also gives a refresh token. The password is never seen; the tokens are kept on the
 *     CalendarIntegration document and never leave the server (not in a response, not in a log).
 *   - A sync creates ONE weekly recurring event per lecture, tutorial and lab, from the first teaching day of the
 *     term (the first day on or after teachingStart that falls on the slot's weekday) to teachingEnd, at the slot's
 *     time in Africa/Cairo, in the student's primary calendar. The ids of those events are saved, so the next sync
 *     removes them first and creates the current ones: no duplicates, and a reopened schedule is picked up.
 *   - Term dates are stored as midnight UTC of the calendar day (the team's convention), so their UTC date is the day.
 *   - A student who removed the access on Google gets "connect again" (409); the stored tokens are dropped.
 *   - Exams (exam timetabling, step 7): syncExams adds one single event (no repeat) per exam of a published
 *     timetable (a final's second-chance midterm time is in its description), at its session's time in Africa/Cairo, tagged usms "exam". Each exam period
 *     keeps its own list of event ids, so syncing the Final again replaces only the Final's events. Disconnecting
 *     removes the class events and every period's exam events.
 */

const { google } = require("googleapis");
const config = require("../config");
const CalendarIntegration = require("../models/CalendarIntegration");

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const TIME_ZONE = "Africa/Cairo"; // the university timezone
const CALENDAR_ID = "primary";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const isConfigured = () => Boolean(config.googleClientId && config.googleClientSecret && config.googleRedirectUri);

// A Google API error carries the whole request, including the Authorization header. Never print or return it: only
// this safe summary.
function describe(error) {
  return `${error?.status ?? error?.response?.status ?? error?.code ?? "no status"}: ${error?.message || "unknown error"}`.slice(0, 300);
}
const statusOf = (error) => Number(error?.status ?? error?.response?.status ?? error?.code) || null;
const isRevoked = (error) =>
  error?.response?.data?.error === "invalid_grant" || /invalid_grant/i.test(error?.message || "") || statusOf(error) === 401;

// ---------------------------------------------------------------------------------------------------------------
// OAuth
// ---------------------------------------------------------------------------------------------------------------

function oauthClient() {
  if (!isConfigured()) throw httpError(503, "Google Calendar is not set up on the server yet");
  return new google.auth.OAuth2(config.googleClientId, config.googleClientSecret, config.googleRedirectUri);
}

// Google's consent page. `state` is the random value the controller keeps in the session and checks on the way back.
// access_type offline + prompt consent make Google return a refresh token every time the student connects.
function authUrl(state) {
  return oauthClient().generateAuthUrl({ access_type: "offline", prompt: "consent", scope: [SCOPE], state, include_granted_scopes: false });
}

// Exchange the one-time `code` Google sent back for tokens and keep them for this student (one integration per student).
// A reconnect keeps the refresh token we already have when Google does not send a new one.
async function connect(studentId, code) {
  let tokens;
  try {
    ({ tokens } = await oauthClient().getToken(code));
  } catch (error) {
    console.error(`Google token exchange failed — ${describe(error)}`);
    throw httpError(502, "Google did not accept the sign-in. Try connecting again.");
  }
  if (!tokens?.access_token) throw httpError(502, "Google did not return access. Try connecting again.");

  const existing = await CalendarIntegration.findOne({ student: studentId }).lean();
  const refreshToken = tokens.refresh_token || existing?.refreshToken;
  if (!refreshToken) throw httpError(502, "Google did not allow offline access. Remove USMS from your Google account's connected apps and connect again.");

  return CalendarIntegration.findOneAndUpdate(
    { student: studentId },
    {
      $set: {
        provider: "Google",
        accessToken: tokens.access_token,
        refreshToken,
        accessTokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : undefined,
        connectedAt: new Date(),
      },
      $setOnInsert: { student: studentId },
    },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
}

// An authorised Google Calendar client for this integration. A new access token (Google refreshes it by itself when the
// old one ran out) is saved as it arrives.
function calendarFor(integration) {
  const auth = oauthClient();
  auth.setCredentials({
    access_token: integration.accessToken,
    refresh_token: integration.refreshToken,
    expiry_date: integration.accessTokenExpiresAt ? new Date(integration.accessTokenExpiresAt).getTime() : undefined,
  });
  auth.on("tokens", (tokens) => {
    const update = { ...(tokens.access_token && { accessToken: tokens.access_token }), ...(tokens.expiry_date && { accessTokenExpiresAt: new Date(tokens.expiry_date) }), ...(tokens.refresh_token && { refreshToken: tokens.refresh_token }) };
    CalendarIntegration.updateOne({ _id: integration._id }, { $set: update }).catch((error) => console.error(`Could not save a refreshed Google token — ${describe(error)}`));
  });
  return { auth, calendar: google.calendar({ version: "v3", auth }) };
}

// ---------------------------------------------------------------------------------------------------------------
// The events (pure functions, no Google involved)
// ---------------------------------------------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, "0");

// The calendar day of a stored term date (midnight UTC of that day).
function calendarDay(date) {
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? null : { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

// The first day on or after `startDate` that falls on `dayName` (Saturday, Sunday ...), as { y, m, d }; null for an unknown day.
function firstDayOnOrAfter(startDate, dayName) {
  const wanted = WEEKDAYS.indexOf(dayName);
  const start = calendarDay(startDate);
  if (wanted === -1 || !start) return null;
  const base = Date.UTC(start.y, start.m - 1, start.d);
  const shifted = new Date(base + ((wanted - new Date(base).getUTCDay() + 7) % 7) * DAY_MS);
  return { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth() + 1, d: shifted.getUTCDate() };
}

const clock = (text) => {
  const match = TIME.exec(String(text ?? "").trim());
  return match ? `${pad(match[1])}:${match[2]}` : null;
};

// The Google event for one slot of one course: { event } or { skipped: "why" } when the slot cannot be placed in the
// calendar (unknown day, missing or backwards times, no such weekday inside the teaching period).
function buildEvent({ course, slot, instructors = [], term }) {
  const first = firstDayOnOrAfter(term?.teachingStart, slot?.day);
  const last = calendarDay(term?.teachingEnd);
  if (!last || !calendarDay(term?.teachingStart)) return { skipped: "the term has no teaching period dates" };
  if (!first) return { skipped: `"${slot?.day ?? ""}" is not a weekday` };
  const startsAt = clock(slot.startTime);
  const endsAt = clock(slot.endTime);
  if (!startsAt || !endsAt) return { skipped: "the slot has no valid start and end time" };
  if (endsAt <= startsAt) return { skipped: "the slot ends before it starts" };
  if (Date.UTC(first.y, first.m - 1, first.d) > Date.UTC(last.y, last.m - 1, last.d)) return { skipped: "no such weekday inside the teaching period" };

  const date = `${first.y}-${pad(first.m)}-${pad(first.d)}`;
  const code = course?.courseCode || "Course";
  const name = course?.courseName || "";
  const kind = slot.type === "Lecture" ? `Lecture (group ${slot.groupNumber ?? "?"})` : `${slot.type} ${slot.groupNumber ?? ""}`.trim();
  const people = instructors.filter(Boolean);
  const description = [
    `Course: ${code}${name ? ` – ${name}` : ""}`,
    `Type: ${kind}`,
    `Time: ${slot.day} ${startsAt}–${endsAt}`,
    slot.room ? `Room: ${slot.room}` : null,
    people.length ? `Instructor${people.length === 1 ? "" : "s"}: ${people.join(", ")}` : null,
    "Added from CAMPUS/OS",
  ].filter(Boolean).join("\n");

  return {
    event: {
      summary: `${code}${name ? ` – ${name}` : ""} (${slot.type})`,
      description,
      ...(slot.room ? { location: slot.room } : {}),
      start: { dateTime: `${date}T${startsAt}:00`, timeZone: TIME_ZONE },
      end: { dateTime: `${date}T${endsAt}:00`, timeZone: TIME_ZONE },
      // Weekly until the last teaching day. Google wants UNTIL in UTC; the end of that day in UTC is later than the end
      // of it in Cairo, and the next weekly occurrence is a week away, so no extra class is added.
      recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${last.y}${pad(last.m)}${pad(last.d)}T235959Z`],
      // Marks the events as ours (and which term), whatever happens to the saved ids.
      extendedProperties: { private: { usms: "schedule", term: String(term._id) } },
    },
  };
}

// Every event of a schedule (ScheduleReadService.exportData's result) for `term`, and the slots that had to be left out.
function buildEvents(data, term) {
  const events = [];
  const skipped = [];
  for (const entry of data.courses || []) {
    for (const slot of entry.slots || []) {
      const built = buildEvent({ course: entry.course, slot, instructors: entry.instructors, term });
      if (built.event) events.push(built.event);
      else skipped.push({ course: entry.course?.courseCode ?? null, type: slot.type ?? null, reason: built.skipped });
    }
  }
  return { events, skipped };
}

// The Google event for one row of a student's exam list (ExamScheduleService.forStudent): { event } or { skipped }.
// One event on that day, no recurrence.
function buildExamEvent(row, data) {
  const startsAt = clock(row?.startTime);
  const endsAt = clock(row?.endTime);
  const day = typeof row?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : null;
  if (!day) return { skipped: "the exam has no date" };
  if (!startsAt || !endsAt) return { skipped: "the exam has no valid start and end time" };
  if (endsAt <= startsAt) return { skipped: "the exam ends before it starts" };
  const code = row.course?.courseCode || "Course";
  const name = row.course?.courseName || "";
  const rooms = (row.rooms || []).filter(Boolean);
  const { period = {}, academicTerm = {} } = data || {};
  const description = [
    `Course: ${code}${name ? ` – ${name}` : ""}`,
    `Exam: ${row.label}`,
    ...(row.secondChance ? [`Missed the midterm? Second chance the same day, ${row.secondChance.startTime}–${row.secondChance.endTime}`] : []),
    `Time: ${[row.weekday, day].filter(Boolean).join(" ")} ${startsAt}–${endsAt}`,
    rooms.length ? `Room${rooms.length === 1 ? "" : "s"}: ${rooms.join(", ")}` : "Rooms: to be announced",
    `${academicTerm.label || ""} ${period.kind || ""} exam timetable, version V${period.revision ?? 0}`.trim(),
    "Added from CAMPUS/OS",
  ].join("\n");
  return {
    event: {
      summary: `${code}${name ? ` – ${name}` : ""} (${row.label})`,
      description,
      ...(rooms.length ? { location: rooms.join(", ") } : {}),
      start: { dateTime: `${day}T${startsAt}:00`, timeZone: TIME_ZONE },
      end: { dateTime: `${day}T${endsAt}:00`, timeZone: TIME_ZONE },
      extendedProperties: { private: { usms: "exam", term: String(academicTerm._id ?? ""), period: String(period._id ?? "") } },
    },
  };
}

function buildExamEvents(data) {
  const events = [];
  const skipped = [];
  for (const row of data?.exams || []) {
    const built = buildExamEvent(row, data);
    if (built.event) events.push(built.event);
    else skipped.push({ course: row.course?.courseCode ?? null, type: row.type ?? null, reason: built.skipped });
  }
  return { events, skipped };
}

// ---------------------------------------------------------------------------------------------------------------
// Sync, status, disconnect
// ---------------------------------------------------------------------------------------------------------------

// Delete one event we created. true when it was deleted, false when it was already gone (404, 410: the student removed
// it in Google Calendar, which is fine). Any other failure is thrown.
async function deleteEvent(calendar, eventId) {
  try {
    await calendar.events.delete({ calendarId: CALENDAR_ID, eventId });
    return true;
  } catch (error) {
    if ([404, 410].includes(statusOf(error))) return false;
    throw error;
  }
}

// Delete the events a previous sync created. Returns how many were really removed.
async function removeEvents(calendar, ids) {
  let removed = 0;
  for (const eventId of ids) if (await deleteEvent(calendar, eventId)) removed += 1;
  return removed;
}

// What the student is told when Google says no. Revoked access also drops the stored tokens, so the status says
// "not connected" and the student can connect again.
async function googleFailure(error, integration) {
  console.error(`Google Calendar request failed — ${describe(error)}`);
  if (isRevoked(error)) {
    await CalendarIntegration.deleteOne({ _id: integration._id });
    return httpError(409, "Google access was removed or has expired. Connect your Google Calendar again.");
  }
  const status = statusOf(error);
  if (status === 403) return httpError(502, "Google Calendar refused the request. Check that the Calendar API is enabled for the project and the access was granted.");
  if (status === 429) return httpError(503, "Google is limiting requests right now. Try again in a minute.");
  return httpError(502, "Google Calendar could not be reached. Try again.");
}

// Replace what the last sync put in the student's calendar with `data`'s schedule for `term`.
// Returns { eventsCreated, removed, skipped, syncedAt }.
async function sync(integration, data, term) {
  const { events, skipped } = buildEvents(data, term);
  if (!events.length) throw httpError(409, "Your schedule has no classes that can be added to a calendar.");

  const { calendar } = calendarFor(integration);
  const pending = [...(integration.syncedEventIds || [])]; // the last sync's events not removed yet
  const created = [];
  let removed = 0;
  try {
    while (pending.length) {
      if (await deleteEvent(calendar, pending[0])) removed += 1;
      pending.shift();
    }
    for (const requestBody of events) {
      const response = await calendar.events.insert({ calendarId: CALENDAR_ID, requestBody });
      created.push(response.data.id);
    }
  } catch (error) {
    // Whatever is still in the calendar is remembered (old events not removed yet, new ones already created), so the
    // next sync, or a disconnect, removes it and nothing is left behind or duplicated.
    await CalendarIntegration.updateOne({ _id: integration._id }, { $set: { syncedTerm: term._id, syncedEventIds: [...pending, ...created] } }).catch(() => {});
    throw await googleFailure(error, integration);
  }
  const syncedAt = new Date();
  await CalendarIntegration.updateOne({ _id: integration._id }, { $set: { syncedTerm: term._id, syncedEventIds: created, lastSyncedAt: syncedAt } });
  return { eventsCreated: created.length, removed, skipped, syncedAt };
}

// Replace what the last exam sync of this period put in the student's calendar with `data`'s exams
// (ExamScheduleService.forStudent's result). Other periods' exam events and the class events are left alone.
// Returns { eventsCreated, removed, skipped, syncedAt, revision }.
async function syncExams(integration, data) {
  const { events, skipped } = buildExamEvents(data);
  if (!events.length) throw httpError(409, "You have no exams in this timetable to add to a calendar.");

  const periodId = String(data.period._id);
  const others = (integration.syncedExamEvents || []).filter((entry) => String(entry.examPeriod) !== periodId);
  const mine = (integration.syncedExamEvents || []).find((entry) => String(entry.examPeriod) === periodId);
  const save = (eventIds, extra = {}) =>
    CalendarIntegration.updateOne({ _id: integration._id }, { $set: { syncedExamEvents: [...others, { examPeriod: data.period._id, eventIds, ...extra }] } });

  const { calendar } = calendarFor(integration);
  const pending = [...(mine?.eventIds || [])];
  const created = [];
  let removed = 0;
  try {
    while (pending.length) {
      if (await deleteEvent(calendar, pending[0])) removed += 1;
      pending.shift();
    }
    for (const requestBody of events) {
      const response = await calendar.events.insert({ calendarId: CALENDAR_ID, requestBody });
      created.push(response.data.id);
    }
  } catch (error) {
    // As in sync(): remember whatever is still in the calendar, so nothing is left behind or duplicated.
    await save([...pending, ...created], { revision: mine?.revision, syncedAt: mine?.syncedAt }).catch(() => {});
    throw await googleFailure(error, integration);
  }
  const syncedAt = new Date();
  await save(created, { revision: data.period.revision, syncedAt });
  return { eventsCreated: created.length, removed, skipped, syncedAt, revision: data.period.revision };
}

// What the page needs to show the connection. Never the tokens.
function status(integration) {
  if (!integration) return { connected: false, provider: "Google", connectedAt: null, lastSyncedAt: null, examSyncs: [] };
  return {
    connected: true,
    provider: integration.provider || "Google",
    connectedAt: integration.connectedAt,
    lastSyncedAt: integration.lastSyncedAt || null,
    examSyncs: (integration.syncedExamEvents || []).map((entry) => ({ examPeriod: entry.examPeriod, revision: entry.revision ?? null, syncedAt: entry.syncedAt || null, events: (entry.eventIds || []).length })),
  };
}

// Disconnect: remove our events and revoke the access at Google, as far as they still allow it, then forget the tokens.
// Either step failing (access already revoked, no network) never blocks the disconnect itself.
async function disconnect(integration) {
  let removed = 0;
  try {
    const { calendar } = calendarFor(integration);
    const examEvents = (integration.syncedExamEvents || []).flatMap((entry) => entry.eventIds || []);
    removed = await removeEvents(calendar, [...(integration.syncedEventIds || []), ...examEvents]);
  } catch (error) {
    console.error(`Could not remove calendar events while disconnecting — ${describe(error)}`);
  }
  try {
    await oauthClient().revokeToken(integration.refreshToken || integration.accessToken);
  } catch (error) {
    console.error(`Could not revoke the Google token while disconnecting — ${describe(error)}`);
  }
  await CalendarIntegration.deleteOne({ _id: integration._id });
  return { removed };
}

module.exports = {
  SCOPE, TIME_ZONE, isConfigured, authUrl, connect, sync, syncExams, status, disconnect,
  // pure, exported for tests
  buildEvent, buildEvents, firstDayOnOrAfter, buildExamEvent, buildExamEvents,
};
