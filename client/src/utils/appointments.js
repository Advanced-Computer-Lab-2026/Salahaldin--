// Sprint 3: office-hour appointments. Shared helpers for the student booking page and the host (Advisor /
// Coordinator) pages. Every wall-clock time is the university's (Africa/Cairo), like the server
// (OfficeHoursService.js), whatever the browser's own time zone is.

export const TIME_ZONE = 'Africa/Cairo';
export const ACTIVE = ['Pending', 'Approved', 'CancellationRequested'];
export const NOTICE_HOURS = 24; // the server refuses a time less than 24 hours away (MIN_BOOKING_NOTICE_MS)
export const NOTE_MAX = 1000;
export const MAX_WINDOWS = 42;
export const SLOT_LENGTHS = [10, 15, 20, 30, 45, 60];

export const STATUS = {
  Pending: { label: 'Waiting for approval', chip: 'amber' },
  Approved: { label: 'Confirmed', chip: 'green' },
  CancellationRequested: { label: 'Cancellation asked', chip: 'amber' },
  Rejected: { label: 'Not approved', chip: 'red' },
  Cancelled: { label: 'Cancelled', chip: '' },
  Completed: { label: 'Completed', chip: 'blue' },
  NoShow: { label: 'No-show', chip: 'red' },
  Expired: { label: 'Expired', chip: '' }
};

export const statusLabel = (status) => STATUS[status]?.label || status || 'Unknown';
export const statusChip = (status) => `chip ${STATUS[status]?.chip ?? ''}`.trim();

// What a student can pick as the topic; the text goes in the request's note, which the host reads.
export const TOPICS = ['Discuss my draft', 'Course choice', 'Extra hours', 'Graduation plan', 'Academic standing'];

// Sunday = 0, like Date.getUTCDay and the server's dayOfWeek. The GUC week starts on Saturday.
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const pad = (n) => String(n).padStart(2, '0');

// --- Cairo calendar dates as "YYYY-MM-DD" keys --------------------------------------------------------------

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function cairoParts(value) {
  const parts = partsFormatter.formatToParts(new Date(value));
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

export function dateKey(value = new Date()) {
  const p = cairoParts(value);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function clockOf(value) {
  const p = cairoParts(value);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

const keyToUtcNoon = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 12);
};

export const addDays = (key, days) => new Date(keyToUtcNoon(key) + days * 86400000).toISOString().slice(0, 10);
export const weekdayOf = (key) => new Date(keyToUtcNoon(key)).getUTCDay();
export const daysBetween = (a, b) => Math.round((keyToUtcNoon(b) - keyToUtcNoon(a)) / 86400000);

// The Saturday that starts the GUC week holding `key`.
export const weekStart = (key) => addDays(key, -((weekdayOf(key) + 1) % 7));

export function dayTitle(key, today = dateKey()) {
  const [, m, d] = key.split('-').map(Number);
  const plain = `${DAY_SHORT[weekdayOf(key)]} ${d} ${MONTHS[m - 1]}`;
  const gap = daysBetween(today, key);
  if (gap === 0) return `Today · ${plain}`;
  if (gap === 1) return `Tomorrow · ${plain}`;
  return plain;
}

export function longDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return `${DAY_NAMES[weekdayOf(key)]} ${d} ${MONTHS[m - 1]} ${y}`;
}

export function rangeTitle(fromKey, toKey) {
  const [, m1, d1] = fromKey.split('-').map(Number);
  const [y2, m2, d2] = toKey.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2 - 1]} ${y2}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]} ${y2}`;
}

// "Tue 15 Dec · 10:00–10:30 AM" for an appointment, read in Cairo time.
export function whenText(appointment, today = dateKey()) {
  if (!appointment?.startAt) return '—';
  return `${dayTitle(dateKey(appointment.startAt), today)} · ${range12(clockOf(appointment.startAt), clockOf(appointment.endAt))}`;
}

// How long until it starts, in words: "in 3 days", "in 5 hours", "in 20 minutes", "now".
export function untilText(startAt, now = new Date()) {
  const ms = new Date(startAt).getTime() - now.getTime();
  if (ms <= 0) return 'now';
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `in ${plural(minutes, 'minute', 'minutes')}`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `in ${plural(hours, 'hour', 'hours')}`;
  return `in ${plural(Math.round(hours / 24), 'day', 'days')}`;
}

export const isOver = (appointment, now = new Date()) => new Date(appointment.endAt).getTime() <= now.getTime();

// A request nobody answered before it started can't be approved any more: the server refuses, and its hourly job
// marks it Expired (AppointmentService.closePastAppointments). Treat it as expired from its start time.
export const isLapsed = (appointment, now = new Date()) =>
  appointment.status === 'Pending' && new Date(appointment.startAt).getTime() <= now.getTime();
export const shownStatus = (appointment, now = new Date()) => (isLapsed(appointment, now) ? 'Expired' : appointment.status);

export const isActive = (appointment, now = new Date()) =>
  ACTIVE.includes(appointment.status) && !isOver(appointment, now) && !isLapsed(appointment, now);

// --- Clock times ---------------------------------------------------------------------------------------------

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const toMinutes = (clock) => {
  const match = CLOCK.exec(String(clock || ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
export const toClock = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
export const clock12 = (clock) => {
  const m = toMinutes(clock);
  if (m == null) return clock || '';
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
};
export const range12 = (a, b) => {
  const [at, am] = clock12(a).split(' ');
  const [bt, bm] = clock12(b).split(' ');
  return am === bm ? `${at}–${bt} ${bm}` : `${at} ${am}–${bt} ${bm}`;
};
export const clocks12 = (text) => String(text || '').replace(/(\d{1,2}:\d{2})(?:–(\d{1,2}:\d{2}))?(?!\s?[AP]M)/g, (m, a, b) => (b ? range12(a, b) : clock12(a)));

// How many whole appointments of `appointmentDurationMinutes` fit in a window (the server cuts it the same way).
export function slotsIn(window) {
  const start = toMinutes(window.startTime);
  const end = toMinutes(window.endTime);
  const length = Number(window.appointmentDurationMinutes);
  if (start == null || end == null || end <= start || !(length > 0)) return 0;
  return Math.floor((end - start) / length);
}

// The server's own rules for the weekly windows (OfficeHoursService.validateWindows), per row, so a mistake is
// shown next to its row before anything is sent.
export function windowProblems(windows) {
  const problems = windows.map(() => ({}));
  windows.forEach((w, i) => {
    const start = toMinutes(w.startTime);
    const end = toMinutes(w.endTime);
    const length = Number(w.appointmentDurationMinutes);
    if (!Number.isInteger(w.dayOfWeek) || w.dayOfWeek < 0 || w.dayOfWeek > 6) problems[i].dayOfWeek = 'Pick a day.';
    if (start == null) problems[i].startTime = 'Enter a start time.';
    if (end == null) problems[i].endTime = 'Enter an end time.';
    else if (start != null && end <= start) problems[i].endTime = 'End after the start, on the same day.';
    if (!Number.isInteger(length) || length < 5 || length > 480) problems[i].appointmentDurationMinutes = 'Pick a length.';
    else if (start != null && end != null && end > start && length > end - start) {
      problems[i].appointmentDurationMinutes = `Longer than the window (${end - start} minutes).`;
    }
  });
  for (let i = 0; i < windows.length; i += 1) {
    for (let j = i + 1; j < windows.length; j += 1) {
      const a = windows[i];
      const b = windows[j];
      const [as, ae, bs, be] = [a.startTime, a.endTime, b.startTime, b.endTime].map(toMinutes);
      if (a.dayOfWeek === b.dayOfWeek && [as, ae, bs, be].every((v) => v != null) && as < be && bs < ae) {
        problems[j].startTime = problems[j].startTime || `Overlaps ${range12(a.startTime, a.endTime)} that day.`;
        problems[i].startTime = problems[i].startTime || `Overlaps ${range12(b.startTime, b.endTime)} that day.`;
      }
    }
  }
  return problems;
}

export const sortWindows = (windows) =>
  [...windows].sort((a, b) => WEEK_ORDER.indexOf(a.dayOfWeek) - WEEK_ORDER.indexOf(b.dayOfWeek) || (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0));

// --- A host's own free times (the availability endpoint is for students only) -------------------------------

// Cairo has no daylight saving since 2014 but did before and may again: find the UTC instant of a Cairo wall
// time the way the server does, by correcting a guess with Intl.
export function cairoInstant(key, clock) {
  const [y, m, d] = key.split('-').map(Number);
  const [h, min] = clock.split(':').map(Number);
  const target = Date.UTC(y, m - 1, d, h, min);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const p = cairoParts(guess);
    guess += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return new Date(guess);
}

// The times a host could move an appointment to, in the same shape as the availability endpoint: the published
// weekly windows cut into appointments, minus blocked dates, times less than 24 hours away, and times another
// active appointment holds. The server checks again when it is sent.
export function hostSlots(officeHours, appointments, fromKey, days, { now = new Date() } = {}) {
  if (!officeHours) return [];
  const blocked = new Set(officeHours.blockedDates || []);
  const minStart = now.getTime() + NOTICE_HOURS * 3600000;
  const held = appointments
    .filter((a) => ACTIVE.includes(a.status) && !isOver(a, now))
    .map((a) => [new Date(a.startAt).getTime(), new Date(a.endAt).getTime()]);
  const slots = [];
  for (let i = 0; i < days; i += 1) {
    const key = addDays(fromKey, i);
    if (blocked.has(key)) continue;
    const weekday = weekdayOf(key);
    for (const w of officeHours.weeklyWindows || []) {
      if (w.dayOfWeek !== weekday) continue;
      const start = toMinutes(w.startTime);
      const end = toMinutes(w.endTime);
      const length = w.appointmentDurationMinutes;
      for (let t = start; t + length <= end; t += length) {
        const startAt = cairoInstant(key, toClock(t));
        const endAt = cairoInstant(key, toClock(t + length));
        if (startAt.getTime() < minStart) continue;
        if (held.some(([s, e]) => s < endAt.getTime() && e > startAt.getTime())) continue;
        slots.push({
          date: key,
          startTime: toClock(t),
          endTime: toClock(t + length),
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          durationMinutes: length,
          officeLocation: officeHours.officeLocation
        });
      }
    }
  }
  return slots.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

// --- History -------------------------------------------------------------------------------------------------

const ACTIONS = {
  Requested: 'Requested',
  StudentRescheduledPendingRequest: 'Student changed the time',
  StudentWithdrewPendingRequest: 'Withdrawn by the student',
  HostApproved: 'Approved',
  HostRejected: 'Not approved',
  StudentRequestedCancellation: 'Student asked to cancel',
  HostAcceptedCancellation: 'Cancellation accepted',
  HostRefusedCancellation: 'Cancellation declined',
  HostCancelled: 'Cancelled by the host',
  HostBlockedDate: 'Cancelled: host unavailable that day',
  HostRescheduledAfterAgreement: 'Moved by the host',
  Completed: 'Marked completed',
  NoShow: 'Marked no-show',
  PendingRequestExpired: 'Expired without a decision',
  AppointmentPastDue: 'Time passed',
  AdvisorRemoved: 'Cancelled: advisor removed',
  AdvisorAssignmentChanged: 'Cancelled: advisor changed',
  OfficeLocationUpdated: 'Location changed'
};

const BAD = ['StudentWithdrewPendingRequest', 'HostRejected', 'HostAcceptedCancellation', 'HostCancelled', 'HostBlockedDate', 'NoShow', 'PendingRequestExpired', 'AdvisorRemoved', 'AdvisorAssignmentChanged'];
const GOOD = ['HostApproved', 'HostRefusedCancellation', 'Completed'];

// "Today · 11:43 AM", "Yesterday · 9:10 AM", "Mon 7 Dec · 11:43 AM"
function eventWhen(value) {
  const key = dateKey(value);
  const gap = daysBetween(dateKey(), key);
  const day = gap === 0 ? 'Today' : gap === -1 ? 'Yesterday' : dayTitle(key);
  return `${day} · ${clock12(clockOf(value))}`;
}

export function historyEvents(appointment) {
  const list = appointment?.history || [];
  return list.map((item, index) => ({
    key: `${item.action}-${index}`,
    title: ACTIONS[item.action] || item.action.replace(/([a-z])([A-Z])/g, '$1 $2'),
    text: [item.actor?.fullName, item.message ? `“${item.message}”` : ''].filter(Boolean).join(' · '),
    when: item.at ? eventWhen(item.at) : '',
    tone: BAD.includes(item.action) ? 'bad' : GOOD.includes(item.action) ? 'good' : undefined,
    now: index === list.length - 1
  }));
}

// The newest message the host left the student (a rejection or cancellation reason), if any.
export function hostMessage(appointment) {
  if (appointment?.cancellationMessage) return appointment.cancellationMessage;
  const last = [...(appointment?.history || [])].reverse().find((item) => item.message && item.actor && String(item.actor?._id || item.actor?.id || item.actor) === String(appointment.host?.id));
  return last?.message || '';
}

// --- Add to a calendar ---------------------------------------------------------------------------------------

const stamp = (value) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function eventText(appointment, viewer) {
  const other = viewer === 'host' ? appointment.student : appointment.host;
  const title = viewer === 'host' ? `Office hours: ${other?.fullName || 'student'}` : `Office hours with ${other?.fullName || 'my advisor'}`;
  const details = [appointment.note ? `Topic: ${appointment.note}` : '', 'Booked on CAMPUS/OS.'].filter(Boolean).join('\n');
  return { title, details };
}

export function googleCalendarUrl(appointment, viewer = 'student') {
  const { title, details } = eventText(appointment, viewer);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${stamp(appointment.startAt)}/${stamp(appointment.endAt)}`,
    details,
    location: appointment.officeLocation || '',
    ctz: TIME_ZONE
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const icsEscape = (text) => String(text).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function icsFile(appointment, viewer = 'student') {
  const { title, details } = eventText(appointment, viewer);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CAMPUS OS//Office hours//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appointment.id}@campus-os`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(appointment.startAt)}`,
    `DTEND:${stamp(appointment.endAt)}`,
    `SUMMARY:${icsEscape(title)}`,
    `DESCRIPTION:${icsEscape(details)}`,
    `LOCATION:${icsEscape(appointment.officeLocation || '')}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' });
}

export const icsName = (appointment) => `office-hours-${dateKey(appointment.startAt)}.ics`;
