import { ADVISING_STATUS_ORDER } from './advisingWorkflow.js';

export const ADVISOR_ME = 'me';
export const ADVISOR_NONE = 'unassigned';

export const ADVISING_FILTER_FIELDS = [
  { key: 'major', label: 'Major', all: 'All majors', chip: 'Major', options: ['CS', 'DMET'] },
  {
    key: 'advisingReason',
    label: 'Advising reason',
    all: 'All reasons',
    chip: 'Reason',
    options: ['Probation', 'More Than Two Failed Courses', 'Unattended Courses', 'Undeclared Major', 'Transfer']
  },
  { key: 'scheduleStatus', label: 'Schedule status', all: 'All statuses', chip: 'Status', options: ADVISING_STATUS_ORDER },
  {
    key: 'pendingRequestType',
    label: 'Pending request',
    all: 'Any or none',
    chip: 'Pending request',
    options: ['Slot Change', 'Extra Hours', 'Mandatory Course Removal', 'Exit Exam', 'Graduation Plan']
  }
];

const ADVISOR_ID = /^[a-f\d]{24}$/i;

export function readAdvisingFilters(searchParams) {
  const filters = { search: (searchParams.get('search') || '').trim(), advisor: '' };
  const advisor = searchParams.get('advisor') || '';
  if (advisor === ADVISOR_ME || advisor === ADVISOR_NONE || ADVISOR_ID.test(advisor)) filters.advisor = advisor;
  ADVISING_FILTER_FIELDS.forEach((field) => {
    const value = searchParams.get(field.key) || '';
    filters[field.key] = field.options.includes(value) ? value : '';
  });
  return filters;
}