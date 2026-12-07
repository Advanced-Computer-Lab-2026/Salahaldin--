import { DAYS, PERIODS } from './offerings.js';

export const toMinutes = (time) => {
  const [h, m] = String(time || '')
    .split(':')
    .map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

export { clock12 as to12, range12 } from './appointments.js';

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function periodName(slot) {
  const hit = PERIODS.find((p) => p.startTime === slot?.startTime && p.endTime === slot?.endTime);
  return hit ? `${hit.label} period` : '';
}

export const groupText = (slot) => {
  if (slot?.group == null || slot.group === '') return slot?.type || '';
  return slot.type === 'Lecture' ? `Lecture group ${slot.group}` : `${slot.type} ${slot.group}`;
};

const calendarGroup = (s) => (s.group == null || s.group === '' ? s.type : s.type === 'Lecture' ? `Lecture · Group ${s.group}` : `${s.type} ${s.group}`);

export const seatsText = (slot) => {
  if (slot?.enrolled == null) return '—';
  return slot.maxCapacity ? `${slot.enrolled} / ${slot.maxCapacity}` : `${slot.enrolled}`;
};

export const classPath = (slot) =>
  `/instructor/classes/${encodeURIComponent(slot.offeringId)}/${encodeURIComponent(String(slot.type || '').toLowerCase())}/${encodeURIComponent(slot.group)}`;

export const isGroup = (slot) => Boolean(slot?.offeringId) && Boolean(slot?.type) && slot?.group != null;

export const openLabel = (slot) => `Open the students of ${slot.courseCode} ${groupText(slot).toLowerCase()}`;

export const dayIndex = (day) => {
  const i = DAYS.indexOf(day);
  return i === -1 ? DAYS.length : i;
};

export const cellKey = (code, meta) => `${String(code || '').replace(/ · Clash$/, '')}|${meta || ''}`;

export const tutorialCellKey = (s) => cellKey(s.courseCode, [calendarGroup(s), s.room].filter(Boolean).join(' · '));

export function teachingSessions(slots) {
  return slots.map((s) => ({
    key: `t-${s.slotId}`,
    type: s.type,
    groupNumber: s.group,
    code: s.courseCode,
    name: s.courseName,
    room: s.room,
    day: s.day,
    startTime: s.startTime,
    endTime: s.endTime
  }));
}

export function officeSessions(hours) {
  return hours.map((h) => ({
    key: `o-${h.id}`,
    type: '',
    code: 'Office hours',
    room: h.location,
    day: h.day,
    startTime: h.startTime,
    endTime: h.endTime
  }));
}
