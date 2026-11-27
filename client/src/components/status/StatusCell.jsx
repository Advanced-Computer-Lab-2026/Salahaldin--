import { statusChipClass } from '../../utils/statusChips.js';

// The status tag on its own: lists show the tag without a sentence under it.
export default function StatusCell({ student, status }) {
  const label = status ?? student?.workflowStatus;
  return label ? <span className={statusChipClass(label)}>{label}</span> : null;
}
