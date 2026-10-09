// Shared by the offerings list and details pages (req 23) and the new offering form (req 22).

// Within one year GUC terms run Spring, then Summer, then Winter (Winter 2026 starts in Sep 2026).
const SEASON_ORDER = { Spring: 0, Summer: 1, Winter: 2 };

export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// The five GUC teaching periods, the same times the seed data uses.
export const PERIODS = [
  { label: '1st', startTime: '08:15', endTime: '09:45' },
  { label: '2nd', startTime: '10:00', endTime: '11:30' },
  { label: '3rd', startTime: '11:45', endTime: '13:15' },
  { label: '4th', startTime: '13:45', endTime: '15:15' },
  { label: '5th', startTime: '15:45', endTime: '17:15' }
];

export const SLOT_TYPES = ['Lecture', 'Tutorial', 'Lab'];

// Slot type -> chip colour and short tag (THEME.md 7.13: lecture blue, tutorial amber, lab green).
export const SLOT_STYLE = {
  Lecture: { chip: 'blue', tag: 'LEC' },
  Tutorial: { chip: 'amber', tag: 'TUT' },
  Lab: { chip: 'green', tag: 'LAB' }
};

export const MAJORS = ['CS', 'DMET'];

// A regular course belongs to a Winter or a Spring term (its catalogue offeringSeason), so it can't be
// offered in the other one. German and English courses list both seasons, so they fit either.
// Summer terms take any course. Same rule as the server (req 22).
export function wrongSeason(course, term) {
  const seasons = course?.offeringSeason || [];
  return Boolean(term && ['Winter', 'Spring'].includes(term.season) && seasons.length > 0 && !seasons.includes(term.season));
}

export const termLabel = (term) => (term ? `${term.season} ${term.year}` : '—');

// Newest term first: Winter 2026, Summer 2026, Spring 2026, Winter 2025.
export function sortTerms(terms) {
  return [...terms].sort((a, b) => b.year - a.year || SEASON_ORDER[b.season] - SEASON_ORDER[a.season]);
}

// The term to open by default: the latest term whose termStart has passed, else the newest.
// Same rule as getCurrentTerm() in server/services/WorkflowStatusService.js. Picking the newest alone
// would open a future term (e.g. Winter 2027) that has no offerings yet.
export function defaultTerm(sortedTerms, now = new Date()) {
  const started = sortedTerms
    .filter((t) => t.termStart && new Date(t.termStart) <= now)
    .sort((a, b) => new Date(b.termStart) - new Date(a.termStart));
  return started[0] || sortedTerms[0] || null;
}

export function sortSlots(slots = []) {
  return [...slots].sort(
    (a, b) =>
      SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type) ||
      (a.groupNumber ?? 0) - (b.groupNumber ?? 0) ||
      DAYS.indexOf(a.day) - DAYS.indexOf(b.day) ||
      String(a.startTime).localeCompare(String(b.startTime))
  );
}

// "2 LEC · 6 TUT · 4 LAB"
export function slotSummary(slots = []) {
  const parts = SLOT_TYPES.map((type) => {
    const count = slots.filter((slot) => slot.type === type).length;
    return count ? `${count} ${SLOT_STYLE[type].tag}` : null;
  }).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No slots';
}

// The system-calculated remaining capacity (req 22); falls back to max - assigned if the API leaves it out.
export function slotLeft(slot) {
  return slot.remainingCapacity ?? (slot.maxCapacity ?? 0) - (slot.assignedCount ?? 0);
}

// Seats left per slot type, e.g. "LEC 0 · TUT 5 · LAB 3". Types are kept apart because a student
// needs a seat in each, so a full lecture must not be hidden by free tutorial seats.
export function seatsLeftByType(slots = []) {
  const parts = SLOT_TYPES.filter((type) => slots.some((slot) => slot.type === type)).map((type) => {
    const left = slots.filter((slot) => slot.type === type).reduce((sum, slot) => sum + slotLeft(slot), 0);
    return `${SLOT_STYLE[type].tag} ${left}`;
  });
  return parts.length ? parts.join(' · ') : '—';
}

// req 27: what publishing or unpublishing does, shown before the Administrator confirms.
export const PUBLICATION_EFFECT = {
  Published: 'It can then be used for schedules, graduation plans and slot-change requests in this term.',
  Unpublished:
    'It stops appearing in schedule creation, graduation planning and slot-change requests. The system refuses if a normal student’s schedule, an active or processed advising schedule, or a schedule template uses it.'
};

export function statusChip(status) {
  return status === 'Published' ? 'chip green' : 'chip blue';
}

export function groupLabel(group) {
  return `${group.major || 'Any major'} · S${group.semester ?? '?'}`;
}
