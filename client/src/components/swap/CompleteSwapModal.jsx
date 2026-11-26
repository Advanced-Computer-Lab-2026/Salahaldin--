import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import TicketStrip from '../paper/TicketStrip.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './CompleteSwapModal.css';

const groupText = (n) => (n == null ? '—' : `Group ${n}`);

export default function CompleteSwapModal({ request, myGroup, onClose, onDone, onRefused }) {
  const [state, setState] = useState('confirm');
  const [error, setError] = useState('');
  const busy = state === 'busy';
  const asking = state === 'confirm' || state === 'busy';
  const canSend = asking || state === 'failed';

  const complete = async () => {
    setState('busy');
    setError('');
    try {
      const data = await swapRequestsApi.complete(request.id);
      onDone(data && typeof data === 'object' && !Array.isArray(data) ? data : null);
    } catch (err) {
      if (err.status === 501) {
        setState('unavailable');
        return;
      }
      setError(cleanMessage(err.message));
      if (err.status === 404 || err.status === 409) {
        setState('refused');
        onRefused?.();
        return;
      }
      setState('failed');
    }
  };

  return (
    <Modal title="Complete this swap?" icon="warn" onClose={onClose} busy={busy}>
      <TicketStrip left={{ label: 'You leave', value: groupText(myGroup) }} right={{ label: 'You move into', value: groupText(request.requesterGroup) }} />

      {asking && (
        <WhatHappens
          items={[
            { kind: 'y', text: `You move into ${groupText(request.requesterGroup)} with all its lectures, tutorials and labs` },
            { kind: 'y', text: `The other student moves into ${groupText(myGroup)}` },
            { kind: 'd', text: 'Your courses stay the same' }
          ]}
          footnote="Both of you get an alert. This can't be undone."
        />
      )}

      {state === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div className="col csm-text">
            <b className="px">Not available yet</b>
            <span>Swaps can't be completed yet. Nothing was changed; you are still in {groupText(myGroup)}.</span>
          </div>
        </div>
      )}

      {(state === 'failed' || state === 'refused') && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col csm-text">
            <b className="px">Could not complete the swap</b>
            <span>{error}</span>
            <span>
              Nothing was changed; you are still in {groupText(myGroup)}.{state === 'refused' ? ' The list shows the requests you can complete now.' : ''}
            </span>
          </div>
        </div>
      )}

      <div className="row csm-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {canSend ? 'Keep my group' : 'Close'}
        </button>
        <span className="sp" />
        {canSend && (
          <button type="button" className="btn pri" onClick={complete} disabled={busy}>
            <i className="ic ic-check" aria-hidden="true" />
            {busy ? 'Completing…' : state === 'failed' ? 'Try again' : 'Complete swap'}
          </button>
        )}
      </div>
    </Modal>
  );
}
