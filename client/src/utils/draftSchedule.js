const SLOT_SHORT = { Lecture: 'LEC', Tutorial: 'TUT', Lab: 'LAB' };
const SLOT_ORDER = { Lecture: 0, Tutorial: 1, Lab: 2 };

export const EDITABLE = ['Draft', 'Reopened'];
export const PROCESSABLE = [
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process'
];

const idOf = (value) => (value && typeof value === 'object' ? String(value._id ?? value.id ?? '') : value ? String(value) : '');

function slotParts(entry) {
  const offeringSlots = Array.isArray(entry.offering?.slots) ? entry.offering.slots : [];
  const parts = {};
  (Array.isArray(entry.slots) ? entry.slots : []).forEach((slot) => {
    const full = slot.groupNumber != null ? slot : offeringSlots.find((item) => idOf(item) === idOf(slot.slotId)) || slot;
    const type = full.type || slot.type;
    if (!type || parts[type]) return;
    parts[type] = {
      slotId: idOf(slot.slotId ?? full._id),
      type,
      groupNumber: full.groupNumber ?? null,
      day: full.day || null,
      startTime: full.startTime || null,
      endTime: full.endTime || null,
      room: full.room || null
    };
  });
  return parts;
}

// Every chosen session, in order (a course can have two tutorials); `parts` keeps only the first of each type.
function slotSessions(entry) {
  const offeringSlots = Array.isArray(entry.offering?.slots) ? entry.offering.slots : [];
  return (Array.isArray(entry.slots) ? entry.slots : [])
    .map((slot) => {
      const full = slot.groupNumber != null ? slot : offeringSlots.find((item) => idOf(item) === idOf(slot.slotId)) || slot;
      return {
        slotId: idOf(slot.slotId ?? full._id),
        type: full.type || slot.type || null,
        groupNumber: full.groupNumber ?? null,
        day: full.day || null,
        startTime: full.startTime || null,
        endTime: full.endTime || null,
        room: full.room || null
      };
    })
    .filter((s) => s.type);
}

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

// req 60: the humanities the sheet names (German courses, Seminar, Introduction to Management, Project Management).
// Used while the draft's courses come without courseType.
const HUMANITIES = /^(German\b|Seminar$|Introduction to Management$|Project Management$)/i;
const isHumanities = (course) => HUMANITIES.test((course.courseName || '').trim());

function toCourse(entry) {
  const course = entry.course && typeof entry.course === 'object' ? entry.course : {};
  return {
    id: idOf(entry.course),
    code: course.courseCode || 'Unknown course',
    name: course.courseName || '',
    hours: Number.isFinite(course.creditHours) ? course.creditHours : null,
    type: course.courseType || (isHumanities(course) ? 'Huma' : null), // "Huma" = humanities (req 60)
    mandatory: entry.isMandatory === true,
    slots: slotLabels(entry),
    parts: slotParts(entry),
    sessions: slotSessions(entry)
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
    version: Number.isFinite(schedule.version) ? schedule.version : Number.isFinite(data?.version) ? data.version : null,
    readyForReviewAt: schedule.readyForReviewAt || data?.readyForReviewAt || null,
    studentConfirmedAt: schedule.studentConfirmedAt || data?.studentConfirmedAt || null,
    processedAt: schedule.processedAt || data?.processedAt || null,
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

const ISSUE_KINDS = {
  MANDATORY_COURSE_MISSING: 'Mandatory missing',
  MANDATORY_COURSES_INVALID: 'Mandatory courses',
  MANDATORY_COURSE_NOT_OFFERED: 'Not offered',
  REQUIRED_SLOT_MISSING: 'Missing slot',
  REQUIRED_SLOTS_MISSING: 'Missing slot',
  LECTURE_GROUP_REQUIRED: 'Missing slot',
  MULTIPLE_COMPONENT_GROUPS: 'Slots',
  COMPONENT_GROUP_INCOMPATIBLE: 'Slots',
  SLOT_REFERENCE_INVALID: 'Slots',
  SLOT_NOT_IN_OFFERING: 'Slots',
  SLOT_TYPE_MISMATCH: 'Slots',
  SLOT_TIME_INVALID: 'Slots',
  LECTURE_GROUP_INELIGIBLE: 'Slots',
  PREREQUISITE_UNMET: 'Prerequisite',
  PREREQUISITE_REFERENCE_MISSING: 'Prerequisite',
  OFFERING_UNPUBLISHED: 'Unpublished',
  OFFERING_MISSING: 'Offering',
  OFFERING_TERM_MISMATCH: 'Offering',
  OFFERING_COURSE_MISMATCH: 'Offering',
  COURSE_NOT_OFFERED_IN_SEASON: 'Offering',
  COURSE_GROUP_INELIGIBLE: 'Not eligible',
  COMPLETED_COURSE_SELECTED: 'Already passed',
  DUPLICATE_COURSE: 'Duplicate',
  COURSE_MISSING: 'Course',
  TIMETABLE_CLASH: 'Clash',
  CAPACITY_INVALID: 'Capacity',
  CREDIT_HOURS_EXCEEDED: 'Credit hours',
  CREDIT_HOURS_INVALID: 'Credit hours',
  ACADEMIC_RECORDS_INVALID: 'Records',
  SCHEDULE_EMPTY: 'No courses',
  SCHEDULE_MISSING: 'Draft'
};

export function normalizeValidation(data) {
  const issues = (Array.isArray(data?.issues) ? data.issues : [])
    .map((issue, index) => {
      const blocking = issue?.blocking !== false;
      const codes = Array.isArray(issue?.courseCodes) ? issue.courseCodes.filter(Boolean) : [];
      return {
        key: `${issue?.code || 'ISSUE'}-${index}`,
        kind: ISSUE_KINDS[issue?.code] || 'Issue',
        tone: blocking ? 'red' : '',
        blocking,
        course: codes.length > 0 ? codes.join(' · ') : issue?.courseCode || 'Whole schedule',
        message: issue?.message || 'The server reported a problem without details.'
      };
    })
    .sort((a, b) => Number(b.blocking) - Number(a.blocking));
  const blocking = issues.filter((issue) => issue.blocking).length;
  return {
    isValid: data?.isValid === true && blocking === 0,
    issues,
    blocking,
    notes: issues.length - blocking
  };
}
