import { DAYS, PERIODS } from './offerings.js';

export const SLOT_LENGTHS = [10, 15, 20, 30];

export const toMinutes = (time) => {
  const [h, m] = String(time || '')
    .split(':')
    .map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

export const toTime = (total) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function periodName(slot) {
  const hit = PERIODS.find((p) => p.startTime === slot?.startTime && p.endTime === slot?.endTime);
  return hit ? `${hit.label} period` : '';
}

export function whenText(slot) {
  if (!slot) return '';
  const period = periodName(slot);
  const time = slot.startTime && slot.endTime ? `${slot.startTime}–${slot.endTime}` : '';
  return [slot.day, period, time].filter(Boolean).join(' · ');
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

export const slotsIn = (hours) => {
  const start = toMinutes(hours.startTime);
  const end = toMinutes(hours.endTime);
  const step = Number(hours.slotMinutes);
  if (start == null || end == null || !(step > 0) || end <= start) return 0;
  return Math.floor((end - start) / step);
};

const overlaps = (a, b) => a.day === b.day && toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);

export function officeHourProblems(form, teaching = [], others = []) {
  const out = {};
  const start = toMinutes(form.startTime);
  const end = toMinutes(form.endTime);
  const step = Number(form.slotMinutes);
  if (!DAYS.includes(form.day)) out.day = 'Pick a day.';
  if (start == null) out.startTime = 'Enter a start time.';
  if (end == null) out.endTime = 'Enter an end time.';
  else if (start != null && end <= start) out.endTime = 'The end must be after the start.';
  if (!form.location.trim()) out.location = 'Enter where students meet you, e.g. C3.201.';
  if (!(step > 0)) out.slotMinutes = 'Pick a slot length.';
  if (!out.day && !out.startTime && !out.endTime) {
    if (step > 0 && (end - start) % step !== 0) out.slotMinutes = `${step} minutes doesn't divide ${end - start} minutes. Change the length or the times.`;
    const clash = teaching.find((t) => overlaps(form, t));
    const twin = others.find((o) => overlaps(form, o));
    if (clash) out.startTime = `This overlaps your ${clash.courseCode} ${groupText(clash).toLowerCase()} (${clash.startTime}–${clash.endTime}).`;
    else if (twin) out.startTime = `This overlaps your other office hours on ${twin.day} (${twin.startTime}–${twin.endTime}).`;
  }
  if (form.note.length > 300) out.note = 'Keep the note under 300 characters.';
  return out;
}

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
