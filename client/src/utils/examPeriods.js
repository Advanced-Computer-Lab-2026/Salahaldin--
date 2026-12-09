// Exam periods (exam timetabling): the same rules as server/controllers/ExamPeriodsController.js (readPeriodInput) and
// server/services/ExamPeriodService.js, checked in the browser first so the Administrator sees every problem before
// saving. The server checks them again. Dates are "YYYY-MM-DD", times "HH:mm".

import { clock12 } from './appointments.js';

export const KINDS = ['Midterm', 'Final'];
export const MAX_PERIOD_DAYS = 60;
export const MAX_HOLIDAYS = 30;
export const MAX_HOLIDAY_LABEL = 60;
export const MAX_SESSIONS = 6;
export const MAX_SESSION_LABEL = 40;
export const MAX_EXAMS_PER_DAY = 4;
export const DAY_START = '08:00';
export const DAY_END = '21:00';
export const MIN_SESSION_MINUTES = 30;
export const MAX_SESSION_MINUTES = 240;
export const MIN_BREAK_MINUTES = 30;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const STATUS_CHIP = { Draft: 'blue', Generated: 'amber', Published: 'green' };
export const SESSION_KIND_LABEL = { Exam: 'Exam', SecondChance: 'Second chance' };

// Second-chance midterms sit in a Winter or Spring Final period; Summer has no midterm at all.
export const hasSecondChance = (season, kind) => kind === 'Final' && (season === 'Winter' || season === 'Spring');
export const periodName = (period) => `${period.academicTerm?.label || ''} ${period.kind}`.trim();

const dayTime = (day) => Date.parse(`${day}T00:00:00.000Z`);
export const weekdayOf = (day) => WEEKDAYS[new Date(dayTime(day)).getUTCDay()];
export const isFriday = (day) => new Date(dayTime(day)).getUTCDay() === 5;
export const termDay = (value) => (value ? String(value).slice(0, 10) : '');
const minutesOf = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const collapse = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

// The exam days: every day from start to end, without Fridays and holidays. [] when the dates are not usable.
export function examDays(startDate, endDate, holidays = []) {
  if (!DAY.test(startDate) || !DAY.test(endDate) || startDate > endDate) return [];
  const off = new Set(holidays.map((h) => h.date).filter(Boolean));
  const days = [];
  for (let t = dayTime(startDate); t <= dayTime(endDate) && days.length <= MAX_PERIOD_DAYS; t += DAY_MS) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (!isFriday(day) && !off.has(day)) days.push(day);
  }
  return days;
}

export const EMPTY_FORM = { termId: '', kind: '', startDate: '', endDate: '', holidays: [], sessions: [], maxExamsPerDay: '2' };

export const periodToForm = (period) => ({
  termId: period.academicTerm?._id || '',
  kind: period.kind,
  startDate: period.startDate,
  endDate: period.endDate,
  holidays: (period.excludedDates || []).map((h) => ({ date: h.date, label: h.label })),
  sessions: (period.sessions || []).map((s) => ({ label: s.label || '', kind: s.kind, startTime: s.startTime, endTime: s.endTime })),
  maxExamsPerDay: String(period.maxExamsPerDay ?? 2)
});

/*
 * Every problem with the form:
 *   { termId, kind, startDate, endDate, maxExamsPerDay, period, holidaysList, sessionsList,
 *     holidays: [{ date, label }] (per row), sessions: [{ label, kind, startTime, endTime, row }] (per row) }
 * term: { season, label, termStart, termEnd } of the chosen term · other: the term's other period ({ kind, startDate,
 * endDate }) or null, so a Midterm that runs into the Final shows before saving · kinds: { allowed, existing } on create.
 */
export function validatePeriod(form, { term, other = null, kinds = null, isEdit = false } = {}) {
  const errors = { holidays: [], sessions: [] };
  if (!isEdit) {
    if (!form.termId) errors.termId = 'Choose the term.';
    if (!form.kind) errors.kind = 'Choose Midterm or Final.';
    else if (kinds && !kinds.allowed.includes(form.kind)) errors.kind = `A ${term?.season} term has no ${form.kind} period: its Final carries the midterm's weight too.`;
    else if (kinds && kinds.existing.includes(form.kind)) errors.kind = `${term?.label} already has a ${form.kind} period. Open it from the list to change it.`;
  }

  const { startDate, endDate } = form;
  if (!startDate) errors.startDate = 'Choose the first day of the period.';
  if (!endDate) errors.endDate = 'Choose the last day of the period.';
  if (startDate && endDate) {
    if (startDate > endDate) errors.endDate = 'The last day must be on or after the first day.';
    else if ((dayTime(endDate) - dayTime(startDate)) / DAY_MS + 1 > MAX_PERIOD_DAYS) errors.endDate = `An exam period can be at most ${MAX_PERIOD_DAYS} days long.`;
    const tStart = termDay(term?.termStart);
    const tEnd = termDay(term?.termEnd);
    if (tStart && tEnd && (startDate < tStart || endDate > tEnd)) {
      errors.period = `The period must fall within the ${term.label} term (${tStart} to ${tEnd}).`;
    } else if (other && form.kind === 'Midterm' && endDate >= other.startDate) {
      errors.period = `The Midterm period must end before the Final period starts (${other.startDate}).`;
    } else if (other && form.kind === 'Final' && startDate <= other.endDate) {
      errors.period = `The Final period must start after the Midterm period ends (${other.endDate}).`;
    }
  }

  // Holidays: inside the period, not a Friday, not twice, with a label.
  if (form.holidays.length > MAX_HOLIDAYS) errors.holidaysList = `A period can have at most ${MAX_HOLIDAYS} holidays.`;
  const seen = new Set();
  form.holidays.forEach((h, i) => {
    const e = {};
    if (!h.date) e.date = 'Choose the day.';
    else if (startDate && endDate && startDate <= endDate && (h.date < startDate || h.date > endDate)) e.date = 'This day is outside the period.';
    else if (isFriday(h.date)) e.date = 'Fridays are never exam days, so it needs no holiday.';
    else if (seen.has(h.date)) e.date = 'This day is already a holiday above.';
    if (h.date) seen.add(h.date);
    const label = collapse(h.label);
    if (!label) e.label = 'Name it, like Arafat Day.';
    else if (label.length > MAX_HOLIDAY_LABEL) e.label = `At most ${MAX_HOLIDAY_LABEL} characters.`;
    errors.holidays[i] = e;
  });

  // Sessions: valid times, each ends after it starts, in time order without overlapping, the right kinds.
  const secondChance = hasSecondChance(term?.season, form.kind);
  if (form.sessions.length === 0) errors.sessionsList = 'Add at least one session.';
  else if (form.sessions.length > MAX_SESSIONS) errors.sessionsList = `A period can have at most ${MAX_SESSIONS} sessions a day.`;
  let wellFormed = true;
  form.sessions.forEach((s, i) => {
    const e = {};
    if (!TIME.test(s.startTime || '')) e.startTime = 'Choose the start time.';
    if (!TIME.test(s.endTime || '')) e.endTime = 'Choose the end time.';
    if (e.startTime || e.endTime) wellFormed = false;
    else if (s.startTime >= s.endTime) e.endTime = 'It must end after it starts.';
    else if (s.startTime < DAY_START) e.startTime = `Start at ${clock12(DAY_START)} or later.`;
    else if (s.endTime > DAY_END) e.endTime = `End by ${clock12(DAY_END)}.`;
    else if (minutesOf(s.endTime) - minutesOf(s.startTime) < MIN_SESSION_MINUTES) e.endTime = `A session is at least ${MIN_SESSION_MINUTES} minutes.`;
    else if (minutesOf(s.endTime) - minutesOf(s.startTime) > MAX_SESSION_MINUTES) e.endTime = `A session is at most ${MAX_SESSION_MINUTES / 60} hours.`;
    if (collapse(s.label).length > MAX_SESSION_LABEL) e.label = `At most ${MAX_SESSION_LABEL} characters.`;
    if (s.kind === 'SecondChance' && !secondChance) e.kind = 'Second-chance sessions belong in a Winter or Spring Final only.';
    const prev = form.sessions[i - 1];
    if (!e.startTime && prev && TIME.test(prev.endTime || '') && minutesOf(s.startTime) < minutesOf(prev.endTime) + MIN_BREAK_MINUTES) {
      e.row =
        s.startTime < prev.endTime
          ? `It starts at ${clock12(s.startTime)}, before session ${i} ends at ${clock12(prev.endTime)}.`
          : `Session ${i} ends at ${clock12(prev.endTime)}. Leave at least ${MIN_BREAK_MINUTES} minutes before this one starts.`;
    }
    errors.sessions[i] = e;
  });
  if (!errors.sessionsList && wellFormed) {
    if (!form.sessions.some((s) => s.kind === 'Exam')) errors.sessionsList = 'A period needs at least one Exam session.';
    else if (secondChance && !form.sessions.some((s) => s.kind === 'SecondChance')) {
      errors.sessionsList = 'A Winter or Spring Final needs at least one second-chance session, for students who missed a midterm.';
    }
  }

  const max = String(form.maxExamsPerDay ?? '').trim();
  if (!/^\d+$/.test(max) || Number(max) < 1 || Number(max) > MAX_EXAMS_PER_DAY) {
    errors.maxExamsPerDay = `A whole number from 1 to ${MAX_EXAMS_PER_DAY}.`;
  }

  if (!errors.startDate && !errors.endDate && !errors.period && examDays(startDate, endDate, form.holidays).length === 0) {
    errors.period = 'The period has no exam days once Fridays and holidays are left out.';
  }
  return errors;
}

// The problems as a flat list in page order, each { id, text } for the error summary links.
export function errorList(errors) {
  const out = [];
  const add = (id, text) => text && out.push({ id, text });
  add('pf-term', errors.termId);
  add('pf-kind', errors.kind);
  add('pf-start', errors.startDate);
  add('pf-end', errors.endDate);
  add('pf-start', errors.period);
  add('pf-hol-add', errors.holidaysList);
  errors.holidays.forEach((e, i) => {
    add(`pf-hol-${i}-date`, e.date && `Holiday ${i + 1}: ${e.date}`);
    add(`pf-hol-${i}-label`, e.label && `Holiday ${i + 1}: ${e.label}`);
  });
  add('pf-ses-add', errors.sessionsList);
  // Which control each session problem jumps to (an order problem jumps to the start time).
  const SESSION_FIELD = { startTime: 'start', endTime: 'end', kind: 'kind', label: 'label', row: 'start' };
  errors.sessions.forEach((e, i) => {
    Object.entries(SESSION_FIELD).forEach(([key, field]) => add(`pf-ses-${i}-${field}`, e[key] && `Session ${i + 1}: ${e[key]}`));
  });
  add('pf-max', errors.maxExamsPerDay);
  return out;
}

const cleanHolidays = (holidays) => holidays.map((h) => ({ date: h.date, label: collapse(h.label) })).sort((a, b) => a.date.localeCompare(b.date));
const cleanSessions = (sessions) => sessions.map((s) => ({ label: collapse(s.label), kind: s.kind, startTime: s.startTime, endTime: s.endTime }));

export const formToBody = (form) => ({
  academicTerm: form.termId,
  kind: form.kind,
  startDate: form.startDate,
  endDate: form.endDate,
  excludedDates: cleanHolidays(form.holidays),
  sessions: cleanSessions(form.sessions),
  maxExamsPerDay: Number(form.maxExamsPerDay)
});

// The fields that differ from the saved period, ready to PATCH (holidays and sessions are sent whole).
export function changedPeriodFields(form, period) {
  const saved = periodToForm(period);
  const out = {};
  if (form.startDate !== saved.startDate) out.startDate = form.startDate;
  if (form.endDate !== saved.endDate) out.endDate = form.endDate;
  if (JSON.stringify(cleanHolidays(form.holidays)) !== JSON.stringify(cleanHolidays(saved.holidays))) out.excludedDates = cleanHolidays(form.holidays);
  if (JSON.stringify(cleanSessions(form.sessions)) !== JSON.stringify(cleanSessions(saved.sessions))) out.sessions = cleanSessions(form.sessions);
  if (Number(form.maxExamsPerDay) !== period.maxExamsPerDay) out.maxExamsPerDay = Number(form.maxExamsPerDay);
  return out;
}
