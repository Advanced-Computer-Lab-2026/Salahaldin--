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
  // Request decisions (req 65-69, 108-115)
  Pending: 'amber',
  Submitted: 'amber',
  Approved: 'green',
  Accepted: 'green',
  Rejected: 'red'
};

export function statusChipClass(status) {
  return `chip ${STATUS_CHIP[status] ?? ''}`.trim();
}
