import { useState } from 'react';
import Window from '../ui/Window.jsx';
import Modal from '../ui/Modal.jsx';
import { financialRecordsApi } from '../../services/financialRecordsApi.js';
import { formatMoney } from '../../utils/extraHours.js';
import { formatDateTime } from '../../utils/formatDate.js';

// req 102 (Coordinator, Administrator), on one financial record's page (req 101): reverse the charge of an approved
// extra-hours request that is being cancelled.
//   Paid      -> refund the amount to the student's wallet (once)
//   Deferred  -> cancel the unpaid deferred charge: off the next installment, nothing credited to the wallet (once)
// Either way the request's extra hours are revoked and its courses are taken off the student's draft schedule (a
// Processed schedule is left as it is), and the record keeps who reversed it and when. It cannot be undone, so it is
// confirmed first (THEME 9).
//
// <ReverseChargePanel record={…} request={…} onReversed={(details) => …} onChanged={() => …} />
//   onReversed gets the server's reply (the record's details plus removedFromSchedule); onChanged(message) reloads the
//   page and shows the server's reason when it refuses because the record changed meanwhile (e.g. someone else
//   refunded it).

const ACTIONS = {
  Paid: {
    title: 'Refund to the wallet',
    button: 'Refund',
    icon: 'coin',
    intro: (amount, name) => `Refund ${amount} to ${name}’s wallet.`,
    effects: [
      'The amount is added to the student’s wallet balance.',
      'The request’s extra hours are revoked.',
      'Its courses are taken off the student’s draft schedule (a processed schedule stays as it is).',
      'A payment can be refunded only once.'
    ]
  },
  Deferred: {
    title: 'Cancel the deferred charge',
    button: 'Cancel the charge',
    icon: 'x',
    intro: (amount, name, installment) => `Cancel the ${amount} charge on ${name}’s ${installment || 'next installment'}.`,
    effects: [
      'The charge is taken off the next installment. Nothing is credited to the wallet, since nothing was paid.',
      'The request’s extra hours are revoked.',
      'Its courses are taken off the student’s draft schedule (a processed schedule stays as it is).',
      'A deferred charge can be cancelled only once.'
    ]
  }
};

export default function ReverseChargePanel({ record, request, onReversed, onChanged }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const action = ACTIONS[record.status];
  const approved = request?.coordinatorDecision === 'Approved';
  const name = record.student?.fullName || 'the student';
  const amount = formatMoney(record.amount);

  const close = () => {
    if (busy) return;
    setConfirming(false);
    setError('');
  };

  const reverse = async () => {
    setBusy(true);
    setError('');
    try {
      const details = await financialRecordsApi.reverse(record.id);
      setConfirming(false);
      onReversed(details);
    } catch (err) {
      // Refused because the record changed (already refunded or cancelled, request no longer approved): the page
      // reloads and says why, since this confirmation no longer applies. Anything else stays here to retry.
      if (err.status === 409 || err.status === 404) {
        setConfirming(false);
        onChanged(err.message);
      } else {
        setError(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  // Already reversed: say when and by whom, with no action.
  if (record.status === 'Refunded' || record.status === 'Cancelled') {
    return (
      <Window title="REFUND_OR_CANCEL" icon="coin">
        <div className="alert info" role="status">
          <i className="ic ic-check lg" aria-hidden="true" />
          <div>
            {record.status === 'Refunded' ? 'Refunded to the wallet' : 'This deferred charge was cancelled'}
            {record.reversedAt ? ` on ${formatDateTime(record.reversedAt)}` : ''}
            {record.reversedBy ? ` by ${record.reversedBy.fullName}` : ''}. It cannot be reversed again.
          </div>
        </div>
      </Window>
    );
  }

  // Nothing was taken and nothing is owed (a pending or failed payment attempt), or the request was never approved.
  if (!action || !approved) {
    return (
      <Window title="REFUND_OR_CANCEL" icon="coin">
        <p className="mut" style={{ margin: 0 }}>
          {!action
            ? `Nothing to refund or cancel: a ${record.status.toLowerCase()} payment attempt took no money and leaves nothing owed.`
            : 'Only the charge of an approved extra-hours request can be refunded or cancelled.'}
        </p>
      </Window>
    );
  }

  return (
    <>
      <Window
        title="REFUND_OR_CANCEL"
        icon="coin"
        bodyClassName="win-b col"
        footer={
          <>
            <span className="mut">Only when the request is being cancelled. This cannot be undone.</span>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={() => setConfirming(true)}>
              <i className={`ic ic-${action.icon}`} aria-hidden="true" />
              {action.button}
            </button>
          </>
        }
      >
        <span>{action.intro(amount, name, record.installmentLabel)}</span>
        <ul style={{ margin: 0, paddingLeft: 22 }}>
          {action.effects.map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
      </Window>

      {confirming && (
        <Modal title={action.title} icon="warn" onClose={close} busy={busy}>
          <dl className="dl">
            <dt>Student</dt>
            <dd>{[record.student?.fullName, record.student?.studentId].filter(Boolean).join(' · ') || '—'}</dd>
            <dt>Amount</dt>
            <dd>{amount}</dd>
            <dt>{record.status === 'Paid' ? 'Goes to' : 'Taken off'}</dt>
            <dd>{record.status === 'Paid' ? 'The student’s wallet' : record.installmentLabel || 'The next installment'}</dd>
          </dl>
          <span>
            {record.status === 'Paid'
              ? `${name} gets ${amount} back in the wallet and loses the request’s extra hours.`
              : `${name} no longer owes ${amount} and loses the request’s extra hours.`}{' '}
            This cannot be undone.
          </span>
          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 4 }}>
                <b className="px">{record.status === 'Paid' ? 'Not refunded' : 'Not cancelled'}</b>
                <span>{error}</span>
                <span>You can try again. A charge is never reversed twice: if it already went through, trying again says so.</span>
              </div>
            </div>
          )}
          <div className="row" style={{ gap: 12 }}>
            <button type="button" className="btn" onClick={close} disabled={busy} data-autofocus>
              {error ? 'Close' : 'Keep it'}
            </button>
            <span className="sp" />
            {/* Stays after a failure (e.g. the server did not answer), so the Coordinator can retry right here. A
                refusal because the record changed closes this window instead (see reverse). */}
            <button type="button" className="btn dan" onClick={reverse} disabled={busy}>
              <i className={`ic ic-${action.icon}`} aria-hidden="true" />
              {busy ? 'Working…' : error ? 'Try again' : `${action.button} ${amount}`}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
