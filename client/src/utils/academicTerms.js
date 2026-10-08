import { formatDate } from './formatDate.js';

export const SEASONS = ['Winter', 'Spring', 'Summer'];

// The six dates req 16 defines, in form order. `blocks` says which actions stop after a deadline.
export const DATE_FIELDS = [
  { key: 'termStart', label: 'Term starts', missing: 'Enter the date the term starts.' },
  { key: 'termEnd', label: 'Term ends', missing: 'Enter the date the term ends.' },
  { key: 'teachingStart', label: 'Teaching starts', missing: 'Enter the date teaching starts.' },
  { key: 'teachingEnd', label: 'Teaching ends', missing: 'Enter the date teaching ends.' },
  {
    key: 'advisingDeadline',
    label: 'Advising deadline',
    missing: 'Enter the advising deadline.',
    blocks: 'After this date, advising-season actions for advising students are blocked.'
  },
  {
    key: 'normalSwapDeadline',
    label: 'Whole-schedule swap deadline',
    missing: 'Enter the whole-schedule swap deadline.',
    blocks: 'After this date, normal students can no longer swap their whole schedule.'
  }
];

export const termName = (term) => `${term.season} ${term.year}`;

export const dateRange = (from, to) => `${formatDate(from)} – ${formatDate(to)}`;

// The team stores term dates as midnight UTC, e.g. "2026-12-20T00:00:00.000Z" (seed.js, Postman).
export const toApiDate = (inputValue) => `${inputValue}T00:00:00.000Z`;
export const toInputDate = (isoValue) => (isoValue ? String(isoValue).slice(0, 10) : '');

// Today as "YYYY-MM-DD" in Cairo, so it compares directly with <input type="date"> values.
export const todayInput = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(now);

// A saved term as form values.
export function termToForm(term) {
  const form = { year: String(term.year ?? ''), season: term.season || '' };
  DATE_FIELDS.forEach(({ key }) => {
    form[key] = toInputDate(term[key]);
  });
  return form;
}

// req 17 sends only what changed, in the same shape as POST /api/academicTerms.
export function changedTermFields(form, saved) {
  const changes = {};
  if (Number(form.year) !== saved.year) changes.year = Number(form.year);
  if (form.season !== saved.season) changes.season = form.season;
  DATE_FIELDS.forEach(({ key }) => {
    if (form[key] !== toInputDate(saved[key])) changes[key] = toApiDate(form[key]);
  });
  return changes;
}

export function termStatus(term, now = new Date()) {
  if (now < new Date(term.termStart)) return { label: 'Upcoming', chip: 'blue' };
  if (now > new Date(term.termEnd)) return { label: 'Ended', chip: '' };
  return { label: 'Current', chip: 'green' };
}

// A deadline is open on its own day and closes once that day is over.
export function deadlineOpen(deadline, now = new Date()) {
  return toInputDate(deadline) >= todayInput(now);
}

// Every problem in the term form, keyed by the field's id. Same rules as POST /api/academicTerms (req 16).
// Dates are "YYYY-MM-DD" strings, which compare correctly as text.
export function validateTerm(form, { terms = [], termId } = {}) {
  const errors = {};
  const year = String(form.year).trim();

  if (!year) errors['tf-year'] = 'Enter the year, for example 2027.';
  else if (!/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 2100) {
    errors['tf-year'] = 'Year must be a 4-digit year between 2000 and 2100.';
  }

  if (!SEASONS.includes(form.season)) errors['tf-season'] = 'Choose the season: Winter, Spring or Summer.';
  else if (!errors['tf-year'] && terms.some((t) => t._id !== termId && t.season === form.season && t.year === Number(year))) {
    errors['tf-season'] = `${form.season} ${year} already exists. Choose another season or year.`;
  }

  for (const { key, missing } of DATE_FIELDS) {
    if (!form[key]) errors[`tf-${key}`] = missing;
  }

  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline } = form;
  const show = (value) => formatDate(toApiDate(value));

  if (termStart && termEnd && termEnd <= termStart) {
    errors['tf-termEnd'] = `The term must end after it starts (${show(termStart)}).`;
  }
  if (termStart && teachingStart && teachingStart < termStart) {
    errors['tf-teachingStart'] = `Teaching cannot start before the term starts (${show(termStart)}).`;
  }
  if (teachingStart && teachingEnd && teachingEnd <= teachingStart) {
    errors['tf-teachingEnd'] = `Teaching must end after it starts (${show(teachingStart)}).`;
  } else if (termEnd && teachingEnd && teachingEnd > termEnd) {
    errors['tf-teachingEnd'] = `Teaching cannot end after the term ends (${show(termEnd)}).`;
  }

  const insideTerm = termStart && termEnd && termEnd > termStart;
  if (insideTerm && advisingDeadline && (advisingDeadline < termStart || advisingDeadline > termEnd)) {
    errors['tf-advisingDeadline'] = `The advising deadline must fall within the term (${show(termStart)} – ${show(termEnd)}).`;
  }
  if (insideTerm && normalSwapDeadline && (normalSwapDeadline < termStart || normalSwapDeadline > termEnd)) {
    errors['tf-normalSwapDeadline'] = `The swap deadline must fall within the term (${show(termStart)} – ${show(termEnd)}).`;
  }

  return errors;
}
