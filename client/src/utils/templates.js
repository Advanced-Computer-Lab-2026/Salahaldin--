// Standard schedule templates (req 28). The defaults and checks follow readTemplateInput() in
// server/controllers/ScheduleTemplatesController.js, so the form shows what the server will accept.
import { DAYS, SLOT_TYPES } from './offerings.js';

export const SEMESTERS = Array.from({ length: 10 }, (_, i) => i + 1);

// The lecture group(s) a template's courses attend, e.g. [2] (from courses[].groups.lecture in the API responses).
export const lectureGroupsOf = (t) =>
  [...new Set((t.courses || []).map((c) => c.groups?.lecture).filter((g) => g !== null && g !== undefined))].sort((a, b) => a - b);

// "CS · Semester 7 · Group 2 · Tutorial 23": the lecture group (when the courses are known) and the tutorial
// number, which is the template's own number (study group 23 attends tutorial 23 and lab 23).
export function templateName(t) {
  const groups = lectureGroupsOf(t);
  const group = groups.length > 0 ? ` · ${groups.length === 1 ? 'Group' : 'Groups'} ${groups.join(', ')}` : '';
  return `${t.major} · Semester ${t.semester}${group} · Tutorial ${t.groupNumber}`;
}

// An offering with no eligible groups is open to everyone (the server only checks a non-empty list).
export function isOpenTo(offering, major, semester) {
  const groups = offering.eligibleGroups || [];
  return groups.length === 0 || groups.some((g) => g.major === major && g.semester === semester);
}

export const typesOf = (offering) => SLOT_TYPES.filter((type) => (offering.slots || []).some((s) => s.type === type));

export const numbersOf = (offering, type) =>
  [...new Set((offering.slots || []).filter((s) => s.type === type).map((s) => s.groupNumber))].sort((a, b) => a - b);

// Every weekly session of one group (two lectures a week, a double lab).
export const sessionsOf = (offering, type, number) =>
  (offering.slots || [])
    .filter((s) => s.type === type && s.groupNumber === number)
    .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || String(a.startTime).localeCompare(String(b.startTime)));

const isForGroup = (slot, major, semester) => (slot.eligibleGroups || []).some((g) => g.major === major && g.semester === semester);

// The group numbers the study group attends in one offering, per slot type ('' = not chosen yet).
// `chosen` holds what the Coordinator picked by hand; the rest gets the server's defaults:
//  - tutorial / lab: the only one, else the one with the study group's own number (tutorial 23 for group 23);
//  - lecture group: the only one, else the group the chosen tutorial or lab belongs to,
//    else the only lecture group meant for this major and semester.
export function effectivePicks(offering, chosen = {}, { major, semester, groupNumber }) {
  const picks = {};
  for (const type of ['Tutorial', 'Lab']) {
    const numbers = numbersOf(offering, type);
    if (numbers.length === 0) continue;
    if (chosen[type] !== undefined && chosen[type] !== '') picks[type] = Number(chosen[type]);
    else if (numbers.length === 1) picks[type] = numbers[0];
    else picks[type] = numbers.includes(groupNumber) ? groupNumber : '';
  }
  const lectures = numbersOf(offering, 'Lecture');
  if (lectures.length > 0) {
    if (chosen.Lecture !== undefined && chosen.Lecture !== '') picks.Lecture = Number(chosen.Lecture);
    else if (lectures.length === 1) picks.Lecture = lectures[0];
    else {
      const linked = ['Tutorial', 'Lab']
        .flatMap((type) => (picks[type] === '' || picks[type] === undefined ? [] : sessionsOf(offering, type, picks[type])))
        .find((s) => s.lectureGroup !== undefined && s.lectureGroup !== null);
      const meantForUs = [
        ...new Set((offering.slots || []).filter((s) => s.type === 'Lecture' && isForGroup(s, major, semester)).map((s) => s.groupNumber))
      ];
      if (linked && lectures.includes(linked.lectureGroup)) picks.Lecture = linked.lectureGroup;
      else picks.Lecture = meantForUs.length === 1 ? meantForUs[0] : '';
    }
  }
  return picks;
}

export const chosenSessions = (offering, picks) =>
  SLOT_TYPES.flatMap((type) => (picks[type] === undefined || picks[type] === '' ? [] : sessionsOf(offering, type, picks[type])));

// "HH:MM" strings compare correctly as text: two sessions overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// Every pair of chosen sessions that overlap. Items are { slot, code }.
export function findClashes(items) {
  const clashes = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (overlaps(items[i].slot, items[j].slot)) clashes.push([items[i], items[j]]);
    }
  }
  return clashes;
}

// "CSEN 501 group 2 lecture", "CSEN 501 tutorial 23" (the server's wording).
export const sessionName = (code, slot) =>
  `${code} ${slot.type === 'Lecture' ? `group ${slot.groupNumber} lecture` : `${slot.type.toLowerCase()} ${slot.groupNumber}`}`;

// Allowed but worth a look, the same warnings the server returns: a lecture group meant for other
// students, or a tutorial / lab paired with a group it doesn't belong to.
export function pickWarnings(offering, picks, { major, semester }) {
  const code = offering.course?.courseCode || 'This course';
  const warnings = [];
  const lecture = picks.Lecture === undefined || picks.Lecture === '' ? null : sessionsOf(offering, 'Lecture', picks.Lecture)[0];
  if (lecture && (lecture.eligibleGroups || []).length > 0 && !isForGroup(lecture, major, semester)) {
    const forWhom = lecture.eligibleGroups.map((g) => `${g.major} semester ${g.semester}`).join(', ');
    warnings.push(`${code}: group ${lecture.groupNumber}'s lectures are for ${forWhom}, not ${major} semester ${semester}.`);
  }
  if (lecture) {
    for (const type of ['Tutorial', 'Lab']) {
      if (picks[type] === undefined || picks[type] === '') continue;
      const session = sessionsOf(offering, type, picks[type]).find((s) => s.lectureGroup !== undefined && s.lectureGroup !== null);
      if (session && session.lectureGroup !== lecture.groupNumber) {
        warnings.push(
          `${code}: ${type.toLowerCase()} ${session.groupNumber} belongs to group ${session.lectureGroup}, but this template uses group ${lecture.groupNumber}'s lectures.`
        );
      }
    }
  }
  return warnings;
}

// "Sat 08:15–09:45 · C7.301"
export const sessionTime = (slot) => `${String(slot.day).slice(0, 3)} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}`;
