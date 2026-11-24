// Status -> chip colour, exactly as THEME.md section 8. Unknown statuses fall back to the neutral chip.
const STATUS_CHIP = {
  Processed: 'green',
  'Schedule Assigned': 'green',
  'Swap Completed': 'green',
  'Ready for Student Review': 'amber',
  'Change Request Pending': 'amber',
  'Pending Approval': 'amber',
  'Awaiting Payment Choice': 'amber',
  'Ready to Process': 'amber',
  'Swap Request Open': 'amber',
  Draft: 'blue',
  'Not Started': 'blue',
  Reopened: 'blue',
  'Deferred to Next Installment': 'blue',
  'Schedule Not Assigned': 'blue',
  'Swap Expired': 'red',
  'Swap Withdrawn': '',
  // Request decisions (req 65)
  Pending: 'amber',
  Approved: 'green',
  Rejected: 'red',
  // Graduation plans (req 110): a submitted plan waits on the Coordinator; an accepted one is done.
  Submitted: 'amber',
  Accepted: 'green',
  Paid: 'green',
  Failed: 'red',
  Refunded: 'blue',
  // Extra-hours financial records (req 98): a deferred charge waits like "Deferred to Next Installment"; a cancelled
  // charge is closed, like a withdrawn swap.
  Deferred: 'blue',
  Cancelled: ''
};

export function statusChipClass(status) {
  return `chip ${STATUS_CHIP[status] ?? ''}`.trim();
}
