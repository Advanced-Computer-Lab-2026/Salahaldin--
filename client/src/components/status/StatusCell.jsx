import { statusChipClass } from '../../utils/statusChips.js';
import { nextStep, pendingLine } from '../../utils/statusSentence.js';
import './StatusCell.css';

export default function StatusCell({ student, viewer, status }) {
  const label = status ?? student?.workflowStatus;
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
