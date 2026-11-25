import { DAYS } from './offerings.js';
import { formatDate } from './formatDate.js';
import { daysUntil } from './academicTerms.js';

export const SHORT_DAY = { Saturday: 'Sat', Sunday: 'Sun', Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu' };

export const groupsText = (list = []) => (list.length ? `${list.length === 1 ? 'Group' : 'Groups'} ${list.join(', ')}` : '');

export const andList = (items) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

export const dayMonth = (value) => (value ? formatDate(value).replace(/\s\d{4}$/, '') : '');

export function sessionsFromWeekly(weekly) {
  return Object.values(weekly || {})
    .flat()
    .map((s) => ({
      key: `${s.slotId}-${s.courseCode}`,
      type: s.type,
      code: s.courseCode,
      name: s.courseName,
      room: s.room,
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
      groupNumber: s.groupNumber
    }));
}

export function weekFacts(days) {
  const used = DAYS.filter((day) => days.includes(day));
  const off = DAYS.filter((day) => !days.includes(day));
  return { used, off };
}

export function weekLine(sessions) {
  const { off } = weekFacts(sessions.map((s) => s.day));
  const count = `${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}`;
  return off.length ? `${count} · ${andList(off)} off` : count;
}

export function groupDays(group) {
  const days = (group?.courses || []).flatMap((course) => (course.slots || []).map((slot) => slot.day));
  const { used, off } = weekFacts(days);
  return { used: used.map((day) => SHORT_DAY[day]), off: off.map((day) => SHORT_DAY[day]) };
}

export const daysLeft = (dateText, now = new Date()) => daysUntil(dateText, now);

export const readableDates = (text) =>
  String(text ?? '').replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (iso) => formatDate(`${iso}T12:00:00Z`));

export function closedSentence(reason) {
  const text = readableDates(reason).trim().replace(/\.$/, '');
  return /has passed$/.test(text) ? `${text}, so no swap can be completed.` : `${text}.`;
}
