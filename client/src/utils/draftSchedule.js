const SLOT_SHORT = { Lecture: 'LEC', Tutorial: 'TUT', Lab: 'LAB' };
const SLOT_ORDER = { Lecture: 0, Tutorial: 1, Lab: 2 };

export const EDITABLE = ['Draft', 'Reopened'];

const idOf = (value) => (value && typeof value === 'object' ? String(value._id ?? value.id ?? '') : value ? String(value) : '');

function slotLabels(entry) {
  const offeringSlots = Array.isArray(entry.offering?.slots) ? entry.offering.slots : [];
  return (Array.isArray(entry.slots) ? entry.slots : [])
    .map((slot) => {
      const full = slot.groupNumber != null ? slot : offeringSlots.find((item) => idOf(item) === idOf(slot.slotId)) || slot;
      return { type: full.type || slot.type, group: full.groupNumber };
    })
    .sort((a, b) => (SLOT_ORDER[a.type] ?? 9) - (SLOT_ORDER[b.type] ?? 9))
    .map((slot) => [SLOT_SHORT[slot.type] || slot.type, slot.group].filter((part) => part != null && part !== '').join(' '));
}

function toCourse(entry) {
  const course = entry.course && typeof entry.course === 'object' ? entry.course : {};
  return {
    id: idOf(entry.course),
    code: course.courseCode || 'Unknown course',
    name: course.courseName || '',
    hours: Number.isFinite(course.creditHours) ? course.creditHours : null,
    type: course.courseType || null, // "Huma" = humanities (req 60)
    mandatory: entry.isMandatory === true,
    slots: slotLabels(entry)
  };
}

export function normalizeDraft(data) {
  const schedule = data?.schedule && typeof data.schedule === 'object' ? data.schedule : data || {};
  const term = data?.academicTerm && typeof data.academicTerm === 'object' ? data.academicTerm : schedule.academicTerm;
  const courses = (Array.isArray(schedule.courses) ? schedule.courses : [])
    .map(toCourse)
    .sort((a, b) => Number(b.mandatory) - Number(a.mandatory) || a.code.localeCompare(b.code));
  return {
    status: schedule.status || 'Not Started',
    termId: idOf(term),
    term: term && typeof term === 'object' && term.season ? { season: term.season, year: term.year } : null,
    updatedAt: schedule.updatedAt || null,
    courses,
    hours: courses.reduce((sum, course) => sum + (course.hours || 0), 0),
    // req 60: { included, season } of the bachelor project on this draft
    bachelorProject: schedule.bachelorProject?.included
      ? { included: true, season: schedule.bachelorProject.season || null }
      : { included: false, season: null }
  };
}

export function keepTerm(current, next) {
  return { ...next, term: next.term || current?.term || null, termId: next.termId || current?.termId || '' };
}