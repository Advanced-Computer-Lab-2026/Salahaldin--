// Shared by the course catalogue (req 19, 21) and the course form (req 18, 20).
// The limits are the same as the server's checks in server/controllers/CoursesController.js.
import { MAJORS } from './offerings.js';

export { MAJORS };

export const COURSE_TYPES = ['Core', 'Elective', 'Huma'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];
export const SEMESTERS = Array.from({ length: 10 }, (_, i) => i + 1);
export const MIN_CREDIT_HOURS = 1;
export const MAX_CREDIT_HOURS = 20;
export const MAX_NAME_LENGTH = 120;

// Course type -> chip colour. Plain chips (no dot): a course type is a category, not a status.
export const TYPE_STYLE = {
  Core: { chip: 'blue', label: 'Core' },
  Elective: { chip: 'green', label: 'Elective' },
  Huma: { chip: 'violet', label: 'Huma (humanities)' }
};

// "csen501" or "CSEN  501" -> "CSEN 501". Returns null when it is not a course code.
export function normalizeCode(value) {
  const match = String(value ?? '').trim().match(/^([A-Za-z]{2,8})\s*(\d{3,4})$/);
  return match ? `${match[1].toUpperCase()} ${match[2]}` : null;
}

export const cleanName = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

export const hoursLabel = (hours) => (hours == null ? '—' : `${hours} credit ${hours === 1 ? 'hour' : 'hours'}`);

// The catalogue courses that list this course as a prerequisite.
export function requiredBy(courseId, courses) {
  return courses.filter((c) => (c.prerequisites || []).some((p) => (p._id || p) === courseId));
}

// The prerequisite chain that would lead back to the course itself, e.g. ["CSEN 301", "CSEN 401", "CSEN 301"],
// or null. Same check as the server's req 20 loop check, so the admin sees it before saving.
export function prerequisiteLoop(courseId, courseCode, prerequisiteIds, courses) {
  if (!courseId) return null;
  const byId = new Map(courses.map((c) => [c._id, c]));
  const stack = prerequisiteIds.map((id) => ({ id, chain: [courseCode, byId.get(id)?.courseCode] }));
  const visited = new Set();
  while (stack.length > 0) {
    const { id, chain } = stack.pop();
    if (id === courseId) return [...chain.slice(0, -1), courseCode];
    if (visited.has(id)) continue;
    visited.add(id);
    for (const next of byId.get(id)?.prerequisites || []) {
      const nextId = next._id || next;
      stack.push({ id: nextId, chain: [...chain, byId.get(nextId)?.courseCode] });
    }
  }
  return null;
}

// The catalogue list keeps its filters in its URL. Opening a course remembers that URL and the opened course,
// so the details page's Back returns to the same filtered list, at the same row. sessionStorage can be
// unavailable (private mode), so both helpers fail quietly.
const CATALOGUE_VIEW_KEY = 'usms:course-catalogue-view';

export function saveCatalogueView(view) {
  try {
    sessionStorage.setItem(CATALOGUE_VIEW_KEY, JSON.stringify(view));
  } catch {
    // Back then simply opens the unfiltered list.
  }
}

export function readCatalogueView() {
  try {
    return JSON.parse(sessionStorage.getItem(CATALOGUE_VIEW_KEY)) || {};
  } catch {
    return {};
  }
}
