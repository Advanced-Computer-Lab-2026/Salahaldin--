import { useState } from 'react';
import Window from '../ui/Window.jsx';
import Modal from '../ui/Modal.jsx';
import { financialRecordsApi } from '../../services/financialRecordsApi.js';
import { formatMoney } from '../../utils/extraHours.js';
import { formatDateTime } from '../../utils/formatDate.js';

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

  if (record.status === 'Refunded' || record.status === 'Cancelled') {
    return (
      <Window title="Refund or cancel" icon="coin">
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

  if (!action || !approved) {
    return (
      <Window title="Refund or cancel" icon="coin">
        <p className="mut u-m-0">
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
        title="Refund or cancel"
        icon="coin"
        bodyClassName="win-b col"
        footer={
          <>
            <span className="mut">Only when the request is being cancelled. This cannot be undone.</span>
            <span className="sp" />
            <button type="button" className="btn out-dan" onClick={() => setConfirming(true)}>
              <i className={`ic ic-${action.icon}`} aria-hidden="true" />
              {action.button}
            </button>
          </>
        }
      >
        <span>{action.intro(amount, name, record.installmentLabel)}</span>
        <ul className="u-m-0 u-pl-22">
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
              <div className="col u-gap-4">
                <b className="px">{record.status === 'Paid' ? 'Not refunded' : 'Not cancelled'}</b>
                <span>{error}</span>
                <span>You can try again. A charge is never reversed twice: if it already went through, trying again says so.</span>
              </div>
            </div>
          )}
          <div className="row u-gap-12">
            <button type="button" className="btn" onClick={close} disabled={busy} data-autofocus>
              {error ? 'Close' : 'Keep it'}
            </button>
            <span className="sp" />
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
