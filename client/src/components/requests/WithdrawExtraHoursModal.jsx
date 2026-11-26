import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDate } from '../../utils/formatDate.js';
import './WithdrawExtraHoursModal.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export default function WithdrawExtraHoursModal({ request, onClose, onDone, onRefused }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = request.student?.fullName?.split(' ')[0] || 'The student';

  const withdraw = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await extraHoursRequestsApi.withdraw(request.id);
      onDone(result?.scheduleStatus ?? null);
    } catch (err) {
      setBusy(false);
      setError(cleanMessage(err.message));
      if (err.status === 409 || err.status === 404) onRefused?.();
    }
  };

  return (
    <Modal title="Withdraw this request?" icon="warn" onClose={onClose} busy={busy}>
      <dl className="dl">
        <dt>Student</dt>
        <dd>{[request.student?.fullName, request.student?.studentId].filter(Boolean).join(' · ') || 'Unknown student'}</dd>
        <dt>Courses</dt>
        <dd>
          {request.courses.map((course) => course.code).join(', ') || 'No courses'} · {plural(request.hours, 'extra hour', 'extra hours')}
        </dd>
        <dt>Sent</dt>
        <dd>{request.submittedAt ? formatDate(request.submittedAt) : '—'}</dd>
      </dl>
      <WhatHappens
        items={[
          { kind: 'n', text: "The coordinator won't see it any more" },
          { kind: 'y', text: `${name}'s schedule goes back to the status it had before you asked, and the builder opens again` },
          { kind: 'd', text: `You can send a new request later from ${name}'s Schedule tab` }
        ]}
        footnote="This can't be undone."
      />
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col wxh-err">
            <b className="px">Could not withdraw it</b>
            <span>{error}</span>
            <span>Nothing was withdrawn. The request now shows its latest status.</span>
          </div>
        </div>
      )}
      <div className="row wxh-foot">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {error ? 'Close' : 'Keep it'}
        </button>
        <span className="sp" />
        {!error && (
          <button type="button" className="btn dan" onClick={withdraw} disabled={busy}>
            {busy ? 'Withdrawing…' : 'Withdraw request'}
          </button>
        )}
      </div>
    </Modal>
  );
}
