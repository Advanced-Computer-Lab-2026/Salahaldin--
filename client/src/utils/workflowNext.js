const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';

export function workflowNext({ blockingStep, workflowStatus, advisorName, studentName }) {
  const adv = advisorName || 'the advisor';
  const who = first(studentName) || 'the student';
  switch (blockingStep) {
    case 'Waiting for a schedule to be assigned':
      return 'Waiting for a schedule to be assigned.';
    case 'Waiting for a swap partner':
      return 'Waiting for another student in a wanted group to accept.';
    case 'Advisor must start the schedule':
      return `Waiting for ${adv} to start the schedule.`;
    case 'Advisor must finish the draft':
      return `Waiting for ${adv} to finish the draft.`;
    case 'Student must review the schedule':
      return `Waiting for ${who} to review the schedule.`;
    case 'Advisor must answer a slot change request':
      return `Waiting for ${adv} to answer a slot change request.`;
    case 'Coordinator must approve extra hours':
      return 'Your turn: approve or reject the extra hours.';
    case 'Student must choose a payment option':
      return `Waiting for ${who} to choose how to pay for their extra hours.`;
    case 'Student must pay the next installment':
      return `Waiting for ${who} to pay the next installment.`;
    case 'Coordinator must process the schedule':
      return 'Your turn: process the schedule.';
    case 'Advisor must update the reopened schedule':
      return `Waiting for ${adv} to update the reopened schedule.`;
    default:
      return workflowStatus === 'Processed' ? 'Done.' : 'Nothing waiting.';
  }
}

