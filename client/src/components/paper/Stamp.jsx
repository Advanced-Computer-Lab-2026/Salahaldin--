export const STAMP_TONES = {
  Paid: 'g',
  Approved: 'g',
  Accepted: 'g',
  Eligible: 'g',
  Processed: 'g',
  Refunded: 'b',
  Deferred: 'b',
  Processing: 'b',
  Submitted: 'b',
  Cancelled: 'r',
  Declined: 'r',
  Rejected: 'r',
  Returned: 'r',
  Withdrawn: 'r',
  Failed: 'r'
};

export default function Stamp({ status, children, tone, drop = false, className = '' }) {
  const color = tone || STAMP_TONES[status] || '';
  return <span className={[drop ? 'stamp2' : 'stmp', color, className].filter(Boolean).join(' ')}>{children || status}</span>;
}
