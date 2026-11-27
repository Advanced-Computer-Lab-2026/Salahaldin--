/*
 * Section 3 fuzzy search. Every word typed must loosely match a word of the text:
 * a prefix, letters in order (close in length), one or two typos, or for numbers a prefix
 * (a 4-digit year also matches its ending, so "26" finds 2026). "wntr 26", "databse" and "csen 5" all work.
 */
function words(x) {
  return String(x).toLowerCase().match(/[a-z]+|\d+/g) || [];
}
function editDist(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function inOrder(q, w) {
  let k = 0;
  for (let i = 0; i < w.length && k < q.length; i += 1) if (w[i] === q[k]) k += 1;
  return k === q.length;
}
function looseIn(q, w) {
  return q[0] === w[0] && q.length >= w.length * 0.5 && inOrder(q, w);
}
function wordMatch(q, w) {
  if (/^\d+$/.test(q)) return /^\d+$/.test(w) && (w.startsWith(q) || (/^(19|20)\d\d$/.test(w) && w.endsWith(q)));
  if (/^\d/.test(w)) return false;
  if (w.startsWith(q) || looseIn(q, w)) return true;
  const allowed = q.length >= 6 ? 2 : q.length >= 3 ? 1 : 0;
  return allowed > 0 && editDist(q, w.slice(0, Math.max(q.length, Math.min(w.length, q.length + 1)))) <= allowed;
}
export function fuzzyMatch(query, text) {
  const qs = words(query);
  const ws = words(text);
  return qs.every(
    (q) =>
      ws.some((w) => wordMatch(q, w)) ||
      (!/^\d/.test(q) &&
        q.length >= 4 &&
        ws.some((w, i) => {
          const rest = ws.slice(i).filter((x) => !/^\d/.test(x)).join('').slice(0, Math.ceil(q.length * 1.6));
          return rest && looseIn(q, rest);
        }))
  );
}

/* Subjects come from the course code prefix (frontend only). */
export const SUBJECTS = [
  ['cs', 'Computer science', ['CSEN', 'CSIS']],
  ['media', 'Media engineering', ['DMET']],
  ['math', 'Maths', ['MATH']],
  ['phys', 'Physics', ['PHYS', 'PHYSP', 'PHYST']],
  ['chem', 'Chemistry', ['CHEMP', 'CHEMT']],
  ['elct', 'Electronics', ['ELCT']],
  ['comm', 'Communications', ['COMM']],
  ['eng', 'Engineering drawing & production', ['ENGD', 'EDPT']],
  ['english', 'English & writing', ['AS', 'RPW', 'CPS']],
  ['german', 'German', ['DE']],
  ['huma', 'Humanities & management', ['HUMA', 'MNGT', 'SEM', 'SM']]
];
export function subjectOf(code) {
  const prefix = String(code || '').trim().split(/\s+/)[0].toUpperCase();
  const hit = SUBJECTS.find((s) => s[2].includes(prefix));
  return hit ? hit[0] : 'other';
}
export function subjectName(key) {
  const hit = SUBJECTS.find((s) => s[0] === key);
  return hit ? hit[1] : 'Other';
}
