import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import TicketStrip from '../paper/TicketStrip.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { dayMonth } from '../../utils/swap.js';
import { slotName, slotWhen } from '../../utils/slotChange.js';

function failure(err) {
  if (err.status === 409) {
    return { title: 'Already answered', text: `${cleanMessage(err.message, 'This request was already answered.')} The list now shows its reply.`, retry: false };
  }
  if (err.status === 404) return { title: 'Not found', text: 'This request no longer exists. The list is up to date.', retry: false };
  if (err.status === 0) return { title: 'Could not withdraw', text: 'The server did not respond. Your request is still pending.', retry: true };
  return { title: 'Could not withdraw', text: `${cleanMessage(err.message)} Your request is still pending.`, retry: true };
}

export default function WithdrawSlotChangeModal({ request, deadline, onClose, onDone, onRefused }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const slot = request.currentSlot;
  const name = slotName(slot);
  const note = request.preferenceNote?.trim();
  const until = dayMonth(deadline);
  const done = error && !error.retry;

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await slotChangeRequestsApi.withdraw(request.id);
      onDone(updated && typeof updated === 'object' && !Array.isArray(updated) ? updated : null);
    } catch (err) {
      const next = failure(err);
      setError(next);
      setBusy(false);
      if (!next.retry) onRefused?.();
    }
  };

  return (
    <Modal title="Withdraw this slot-change request?" icon="warn" onClose={onClose} busy={busy}>
      <TicketStrip
        left={{
          label: `Your slot${request.course?.courseCode ? ` · ${request.course.courseCode}` : ''}`,
          value: name,
          sub: [slotWhen(slot).replace(/–.*$/, ''), slot?.room].filter(Boolean).join(' · ')
        }}
        right={{ label: 'Your request', value: 'Withdrawn', sub: note ? `"${note}"` : '', tone: 'none' }}
        sep="✕"
      />
      <WhatHappens
        items={[
          { kind: 'n', text: "Your advisor and the coordinator won't see it any more" },
          { kind: 'y', text: `You keep ${name}` },
          {
            kind: 'y',
            text: `You can ask again ${until ? `until ${until}` : 'before the advising deadline'}, while your schedule is open for review`
          }
        ]}
        footnote="This can't be undone."
      />
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">{error.title}</b>
            <span>{error.text}</span>
          </div>
        </div>
      )}
      <div className="row mdl-f">
        {done ? (
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            Close
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
              Keep it
            </button>
            <button type="button" className="btn dan" onClick={withdraw} disabled={busy}>
              {busy ? 'Withdrawing…' : error ? 'Try again' : 'Withdraw request'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
