// Shared by the top-bar friends panel, the Friends page and a friend's page.

export const FRIEND_ROLES = ['normalStudent', 'advisingStudent'];

export const firstName = (person) => String(person?.fullName || '').trim().split(/\s+/)[0] || 'your friend';

// "57-20107 · CS · Semester 5": what friends see of each other, without the parts the server left empty.
// "Semester 5" never breaks across two lines.
export function friendLine(person) {
  return [person?.studentId, person?.major, person?.currentSemester != null ? `Semester\u00a0${person.currentSemester}` : null].filter(Boolean).join(' · ');
}

export const requestsWaiting = (n) => `${n} ${n === 1 ? 'request' : 'requests'} waiting`;
