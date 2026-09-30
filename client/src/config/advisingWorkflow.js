export const ADVISING_STATUS_ORDER = [
  'Not Started',
  'Draft',
  'Reopened',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed'
];

export const BLOCKER_TONES = {
  Advisor: 'green',
  Student: 'amber',
  Coordinator: 'violet'
};

export function statusOrder(status) {
  const index = ADVISING_STATUS_ORDER.indexOf(status);
  return index === -1 ? ADVISING_STATUS_ORDER.length : index;
}

export function splitBlockingStep(step) {
  if (!step || step === 'None') return { who: '', action: 'No blocking step. The schedule is final.' };
  const match = step.match(/^(Advisor|Student|Coordinator) must (.+)$/);
  if (!match) return { who: '', action: step };
  const action = match[2];
  return { who: match[1], action: action.charAt(0).toUpperCase() + action.slice(1) };
}