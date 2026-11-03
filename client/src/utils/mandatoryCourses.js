import { termLabel } from './academicHistory.js';

const REASON_TONES = { Failed: 'red', Unattended: 'amber' };

function toCourse(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    id: String(source._id ?? source.id ?? ''),
    code: source.courseCode || 'Unknown course',
    name: source.courseName || '',
    hours: Number.isFinite(source.creditHours) ? source.creditHours : null,
    seasons: Array.isArray(source.offeringSeason) ? source.offeringSeason : []
  };
}

function courseIdOf(raw) {
  if (raw && typeof raw === 'object') return String(raw._id ?? raw.id ?? '');
  return raw ? String(raw) : '';
}

function reasonsOf(candidate, attempts) {
  const given = Array.isArray(candidate.reasons) ? candidate.reasons.filter((reason) => REASON_TONES[reason]) : [];
  if (given.length > 0) return given;
  const found = [];
  if (attempts.some((attempt) => attempt.grade !== 'FA')) found.push('Failed');
  if (attempts.some((attempt) => attempt.grade === 'FA')) found.push('Unattended');
  return found;
}

export function normalizeMandatoryCourses(data) {
  const candidates = (Array.isArray(data?.candidates) ? data.candidates : [])
    .map((candidate) => {
      const course = toCourse(candidate.course);
      const attempts = (Array.isArray(candidate.attempts) ? candidate.attempts : []).map((attempt, index) => ({
        key: String(attempt.id ?? attempt._id ?? index),
        grade: attempt.grade || '—',
        term: termLabel(attempt.academicYear, attempt.season)
      }));
      return {
        ...course,
        key: course.id || course.code,
        attempts,
        reasons: reasonsOf(candidate, attempts).map((reason) => ({ text: reason, tone: REASON_TONES[reason] }))
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  const removals = (Array.isArray(data?.approvedRemovals) ? data.approvedRemovals : []).map((removal, index) => {
    const course = toCourse(removal.course);
    return {
      ...course,
      key: String(removal._id ?? removal.id ?? course.id ?? index),
      approvedOn: removal.respondedAt || null,
      note: removal.responseNote || ''
    };
  });

  const pending = {};
  (Array.isArray(data?.pendingRemovals) ? data.pendingRemovals : []).forEach((request) => {
    const id = courseIdOf(request.course);
    if (id) pending[id] = request.createdAt || null;
  });

  return {
    candidates,
    removals,
    pending,
    failedCount: candidates.filter((course) => course.reasons.some((reason) => reason.text === 'Failed')).length,
    hours: candidates.reduce((sum, course) => sum + (course.hours || 0), 0)
  };
}