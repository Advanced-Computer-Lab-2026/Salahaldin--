import { formatDate } from './formatDate.js';
import { termName, toInputDate, todayInput } from './academicTerms.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function deadlineText(label, value, now) {
  const day = toInputDate(value);
  if (!day) return null;
  const left = Math.round((Date.parse(day) - Date.parse(todayInput(now))) / DAY_MS);
  const when = left < 0 ? 'CLOSED' : left === 0 ? 'LAST DAY' : `${left} ${left === 1 ? 'DAY' : 'DAYS'} LEFT`;
  return { text: `${label} ${formatDate(value).toUpperCase()} · ${when}`, open: left >= 0 };
}

export function tickerFor(term, roleKey, now = new Date()) {
  if (!term) return '';
  const advising = deadlineText('ADVISING DEADLINE', term.advisingDeadline, now);
  const swap = deadlineText('SWAP DEADLINE', term.normalSwapDeadline, now);
  const parts = [termName(term).toUpperCase()];
  if (roleKey === 'normalStudent') {
    if (swap) parts.push(swap.text);
  } else if (roleKey === 'advisingStudent') {
    if (advising) parts.push(advising.text);
    if (advising?.open) parts.push('SUBMIT YOUR PREFERENCES BEFORE THE DEADLINE');
  } else {
    if (advising) parts.push(advising.text);
    if (swap) parts.push(swap.text);
    if (roleKey === 'administrator' && term.termStart && term.termEnd) {
      parts.push(`TERM ${formatDate(term.termStart).toUpperCase()} – ${formatDate(term.termEnd).toUpperCase()}`);
    }
  }
  return parts.length > 1 ? `» ${parts.join(' » ')} «` : '';
}