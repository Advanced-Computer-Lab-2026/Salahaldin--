import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import TicketStrip from '../paper/TicketStrip.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { andList, dayMonth } from '../../utils/swap.js';
import './WithdrawSwapRequestModal.css';

/*
 * req 39: confirm before withdrawing the student's own Open whole-schedule swap request.
 * One state at a time: confirm -> withdrawing -> done (the window closes) | failed | refused | not available yet (501).
 * failed (server error 5xx or no connection): nothing changed, so the red button stays as "Try again".
 * refused (404/409): the request is gone or no longer Open; the list is reloaded and only Close is offered.
 * DELETE /api/swapRequests/:id still answers 501 on the server; the expected answer is in services/swapRequestsApi.js.
 */

const groupsText = (list = []) => (list.length ? `${list.length === 1 ? 'Group' : 'Groups'} ${list.join(', ')}` : '—');

export default function WithdrawSwapRequestModal({ request, deadline, onClose, onDone, onRefused }) {
  // 'confirm' | 'busy' | 'failed' | 'refused' | 'unavailable'
  const [state, setState] = useState('confirm');
  const [error, setError] = useState('');
  const busy = state === 'busy';
  const wanted = request.desiredGroupNumbers || [];
  const mine = request.groupNumberAtSubmission != null ? `Group ${request.groupNumberAtSubmission}` : 'your group';
  const until = dayMonth(deadline);

  const withdraw = async () => {
    setState('busy');
    setError('');
    try {
      const data = await swapRequestsApi.withdraw(request.id);
      onDone(data && typeof data === 'object' && !Array.isArray(data) ? data : null);
    } catch (err) {
      if (err.status === 501) {
        setState('unavailable');
        return;
      }
      setError(cleanMessage(err.message));
      // 404 / 409: the request changed on the server (or isn't there); reload the list so it shows its real status.
      if (err.status === 404 || err.status === 409) {
        setState('refused');
        onRefused?.();
        return;
      }
      setState('failed');
    }
  };

  return (
    <Modal title="Withdraw your swap request?" icon="warn" onClose={onClose} busy={busy}>
      <TicketStrip
        left={{ label: 'You stay in', value: mine }}
        right={{ label: 'Not moving into', value: groupsText(wanted), tone: 'none' }}
        sep="✕"
      />

      {(state === 'confirm' || state === 'busy') && (
        <WhatHappens
          items={[
            { kind: 'n', text: `Students in ${wanted.length === 1 ? 'Group' : 'Groups'} ${andList(wanted.map(String))} can't accept it any more` },
            { kind: 'y', text: `You keep ${mine} and your whole week` },
            { kind: 'y', text: `You can send a new request${until ? ` before ${until}` : ' before the swap deadline'}` }
          ]}
          footnote="This can't be undone."
        />
      )}

      {state === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div className="col wsr-text">
            <b className="px">Not available yet</b>
            <span>Swap requests can't be withdrawn yet. Nothing was changed; your request is still Open.</span>
          </div>
        </div>
      )}

      {(state === 'failed' || state === 'refused') && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col wsr-text">
            <b className="px">Could not withdraw it</b>
            <span>{error}</span>
            <span>
              {state === 'refused'
                ? "Nothing was withdrawn. The list shows the request's latest status."
                : 'Nothing was withdrawn. Your request is still Open.'}
            </span>
          </div>
        </div>
      )}

      <div className="row wsr-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {state === 'confirm' || state === 'busy' || state === 'failed' ? 'Keep it' : 'Close'}
        </button>
        <span className="sp" />
        {(state === 'confirm' || state === 'busy' || state === 'failed') && (
          <button type="button" className="btn dan" onClick={withdraw} disabled={busy}>
            <i className="ic ic-x" aria-hidden="true" />
            {busy ? 'Withdrawing…' : state === 'failed' ? 'Try again' : 'Withdraw request'}
          </button>
        )}
      </div>
    </Modal>
  );
}
