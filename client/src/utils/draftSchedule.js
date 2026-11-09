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
    hours: courses.reduce((sum, course) => sum + (course.hours || 0), 0)
  };
}

export function keepTerm(current, next) {
  return { ...next, term: next.term || current?.term || null, termId: next.termId || current?.termId || '' };
}
export function normalizeEligible(data) {
  return (Array.isArray(data?.courses) ? data.courses : []).map((item) => {
    const course = item.course && typeof item.course === 'object' ? item.course : {};
    return {
      id: idOf(course),
      code: course.courseCode || 'Unknown course',
      name: course.courseName || '',
      hours: Number.isFinite(course.creditHours) ? course.creditHours : null,
      prerequisites: (Array.isArray(course.prerequisites) ? course.prerequisites : []).map((pre) => pre?.courseCode).filter(Boolean)
    };
  });
}

export function normalizeHours(data) {
  const number = (value) => (Number.isFinite(value) ? value : 0);
  return {
    selected: number(data?.selectedCreditHours),
    allowed: number(data?.allowedCreditHours),
    extra: number(data?.extraCreditHours),
    remaining: number(data?.remainingCreditHours),
    maximum: number(data?.maximumCreditHours),
    rule: data?.allowanceRule || ''
  };
}
