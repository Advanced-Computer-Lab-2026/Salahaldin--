import { DAYS, PERIODS } from './offerings.js';
import { isOpenTo } from './templates.js';
import { deadlineOpen } from './academicTerms.js';

export { DAYS, PERIODS };

export const DAYS_OFF = [1, 2, 3];

const time = (value) => (value ? new Date(value).getTime() : NaN);

export function pickAdvisingTerm(terms, now = new Date()) {
  if (!Array.isArray(terms) || terms.length === 0) return null;
  const at = now.getTime();
  const current = terms.find((term) => time(term.termStart) <= at && at <= time(term.termEnd));
  if (current) return current;
  const upcoming = terms.filter((term) => time(term.termStart) > at).sort((a, b) => time(a.termStart) - time(b.termStart));
  if (upcoming.length > 0) return upcoming[0];
  return [...terms].sort((a, b) => time(b.termStart) - time(a.termStart))[0];
}

export function deadlineState(term, now = new Date()) {
  if (!Number.isFinite(time(term?.advisingDeadline))) return 'missing';
  return deadlineOpen(term.advisingDeadline, now) ? 'open' : 'passed';
}

export const rangeText = (range) => `${range.start}–${range.end}`;

export const overlaps = (a, b) => a.start < b.end && b.start < a.end;

export const emptyForm = () => ({
  preferredDays: [],
  avoidedDays: [],
  preferredTimeRanges: [],
  avoidedTimeRanges: [],
  preferredGroups: [],
  desiredDaysOff: '',
  note: ''
});

const listOf = (value) => (Array.isArray(value) ? value : []);
const rangesOf = (value) => listOf(value).map(({ start, end }) => ({ start, end }));

export function toForm(preferences) {
  if (!preferences) return emptyForm();
  return {
    preferredDays: listOf(preferences.preferredDays).filter((day) => DAYS.includes(day)),
    avoidedDays: listOf(preferences.avoidedDays).filter((day) => DAYS.includes(day)),
    preferredTimeRanges: rangesOf(preferences.preferredTimeRanges),
    avoidedTimeRanges: rangesOf(preferences.avoidedTimeRanges),
    preferredGroups: listOf(preferences.preferredGroups).filter((group) => Number.isInteger(group)),
    desiredDaysOff: preferences.desiredDaysOff == null ? '' : String(preferences.desiredDaysOff),
    note: preferences.note || ''
  };
}

export function toBody(form) {
  return {
    preferredDays: form.preferredDays,
    avoidedDays: form.avoidedDays,
    preferredTimeRanges: form.preferredTimeRanges,
    avoidedTimeRanges: form.avoidedTimeRanges,
    preferredGroups: form.preferredGroups,
    desiredDaysOff: form.desiredDaysOff === '' ? null : Number(form.desiredDaysOff),
    note: form.note.trim()
  };
}

export const sameForm = (a, b) => JSON.stringify(toBody(a)) === JSON.stringify(toBody(b));

export function lectureGroupsFor(offerings, major, semester) {
  const numbers = new Set();
  listOf(offerings)
    .filter((offering) => offering.publicationStatus !== 'Unpublished' && isOpenTo(offering, major, semester))
    .forEach((offering) => {
      listOf(offering.slots).forEach((slot) => {
        if (slot.type === 'Lecture' && Number.isInteger(slot.groupNumber) && isOpenTo(slot, major, semester)) {
          numbers.add(slot.groupNumber);
        }
      });
    });
  return [...numbers].sort((a, b) => a - b);
}

export function moveItem(list, index, step) {
  const target = index + step;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export const removeAt = (list, index) => list.filter((_, position) => position !== index);

export const groupText = (group) => `Group ${group}`;

export function daysOffText(value) {
  if (value === '' || value == null) return 'No preference';
  return `${value} ${Number(value) === 1 ? 'day' : 'days'}`;
}

export function listText(items, format = (item) => item) {
  return items.length > 0 ? items.map((item, index) => `${index + 1}. ${format(item)}`).join(', ') : 'None';
}
export function plannerOf(form) {
  const days = {};
  form.preferredDays.forEach((day) => (days[day] = 'Prefer'));
  form.avoidedDays.forEach((day) => (days[day] = 'Avoid'));
  const periods = {};
  PERIODS.forEach((period) => {
    const range = { start: period.startTime, end: period.endTime };
    if (form.avoidedTimeRanges.some((r) => overlaps(r, range))) periods[period.label] = 'Avoid';
    else if (form.preferredTimeRanges.some((r) => overlaps(r, range))) periods[period.label] = 'Prefer';
  });
  return { days, periods };
}

export function timesText(form) {
  const lines = [...form.preferredTimeRanges.map((r) => `Prefer ${rangeText(r)}`), ...form.avoidedTimeRanges.map((r) => `Avoid ${rangeText(r)}`)];
  return lines.length ? lines.map((line, i) => `${i + 1}. ${line}`).join('\n') : 'No preference';
}
