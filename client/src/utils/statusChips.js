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
  Pending: 'amber',
  Approved: 'green',
  Rejected: 'red',
  Returned: 'red',
  Withdrawn: '',
  Submitted: 'amber',
  Accepted: 'green',
  Paid: 'green',
  Failed: 'red',
  Refunded: 'blue',
  Deferred: 'blue',
  Cancelled: ''
};

export function statusChipClass(status) {
  return `chip ${STATUS_CHIP[status] ?? ''}`.trim();
}
