import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { officeHoursApi } from '../../services/instructor.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { plural } from '../../utils/instructor.js';

export default function RemoveOfficeHoursModal({ hours, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const booked = (hours.bookings || []).length;

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await officeHoursApi.remove(hours.id);
      onDone(Number.isFinite(data?.cancelledBookings) ? data.cancelledBookings : booked);
    } catch (err) {
      setError(cleanMessage(err.message));
      setBusy(false);
    }
  };

  return (
    <Modal title="Remove these office hours?" icon="warn" onClose={onClose} busy={busy}>
      <p className="u-m-0">
        <b>{hours.day}</b> {`${hours.startTime}–${hours.endTime}`} · {hours.location}
      </p>
      <WhatHappens
        items={[
          { kind: 'n', text: 'Students can no longer see or book these hours' },
          booked > 0
            ? { kind: 'n', text: `${plural(booked, 'booking', 'bookings')} will be cancelled` }
            : { kind: 'd', text: 'Nobody has booked yet, so no booking is cancelled' },
          booked > 0 && { kind: 'y', text: `${booked === 1 ? 'That student is' : `Those ${booked} students are`} notified` }
        ].filter(Boolean)}
        footnote="This can't be undone."
      />
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">Could not remove them</b>
            <span>{error}</span>
          </div>
        </div>
      )}
      <div className="row mdl-f">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          Keep them
        </button>
        <button type="button" className="btn dan" onClick={remove} disabled={busy}>
          {busy ? 'Removing…' : error ? 'Try again' : 'Remove office hours'}
        </button>
      </div>
    </Modal>
  );
}
