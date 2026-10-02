// Shared by the offerings list (req 23) and the new offering form (req 22).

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
