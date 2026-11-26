import { statusChipClass } from '../../utils/statusChips.js';
import { nextStep, pendingLine } from '../../utils/statusSentence.js';
import './StatusCell.css';

// chipOnly: just the status chip, no blocking-step or pending-request line (the Advising students list).
export default function StatusCell({ student, viewer, status, chipOnly = false }) {
  const label = status ?? student?.workflowStatus;
  if (chipOnly) return label ? <span className={statusChipClass(label)}>{label}</span> : null;
  const step = nextStep(student, viewer);
  const pending = pendingLine(student?.pendingRequestTypes);
  return (
    <span className="stc">
      {label && <span className={statusChipClass(label)}>{label}</span>}
      <span className="stc-nx">
        {step.mine && <b>Your turn:</b>}
        {step.mine ? ' ' : ''}
        {step.text}
      </span>
      {pending && <span className="stc-pd">{pending}</span>}
    </span>
  );
}
