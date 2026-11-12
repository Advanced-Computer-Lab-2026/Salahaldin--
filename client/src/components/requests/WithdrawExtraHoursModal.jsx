import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { formatDate } from '../../utils/formatDate.js';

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
      setError(err.message);
      if (err.status === 409 || err.status === 404) onRefused?.();
    }
  };

  return (
    <Modal title={`Withdraw the request for ${name}?`} icon="warn" onClose={onClose} busy={busy}>
      <dl className="dl">
        <dt>Student</dt>
        <dd>{[request.student?.fullName, request.student?.studentId].filter(Boolean).join(' · ') || 'Unknown student'}</dd>
        <dt>Courses</dt>
        <dd>
          {request.courses.map((course) => course.code).join(', ') || 'No courses'} · {plural(request.hours, 'hour', 'hours')}
        </dd>
        <dt>Sent</dt>
        <dd>{request.submittedAt ? formatDate(request.submittedAt) : '—'}</dd>
      </dl>
      <div className="alert warn">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <div className="col" style={{ gap: 6 }}>
          <b className="px">What happens</b>
          <span>
            The coordinator won't see it any more. {name}'s schedule goes back to the status it had before you asked, and the builder opens again. This
            can't be undone; you can send a new request.
          </span>
        </div>
      </div>
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">Could not withdraw it</b>
            <span>{error}</span>
            <span>Nothing was withdrawn. The request now shows its latest status.</span>
          </div>
        </div>
      )}
      <div className="row" style={{ gap: 12 }}>
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {error ? 'Close' : 'Keep it'}
        </button>
        <span className="sp" />
        {!error && (
          <button type="button" className="btn dan" onClick={withdraw} disabled={busy}>
            <i className="ic ic-x" aria-hidden="true" />
            {busy ? 'Withdrawing…' : 'Withdraw request'}
          </button>
        )}
      </div>
    </Modal>
  );
}
