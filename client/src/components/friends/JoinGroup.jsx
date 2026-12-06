import { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../ui/Modal.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { friendsApi } from '../../services/friendsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { firstName } from '../../utils/friends.js';
import './JoinGroup.css';

const MY_REQUESTS = '/student/swap/requests';

// "Join <friend>'s group" on a friend's page (Normal Students only). joinGroup comes from GET /friends/:userId/schedule
// or /compare: null (nothing to show), available, requested (my open swap request already asks for it), or a reason.
export default function JoinGroup({ friend, joinGroup, termId, sent, onSent, onRefused }) {
  const [open, setOpen] = useState(false);
  if (!joinGroup && !sent) return null;
  const first = firstName(friend);

  if (sent) {
    return (
      <div className="jg-done" role="status">
        <i className="ic ic-check" aria-hidden="true" />
        <span className="u-f-1">Swap request sent for group {sent.groupNumber}.</span>
        <Link className="btn sm" to={sent.requestId ? `${MY_REQUESTS}?request=${encodeURIComponent(sent.requestId)}` : MY_REQUESTS}>
          My swap requests →
        </Link>
      </div>
    );
  }

  const label = `Join ${first}'s group (${joinGroup.groupNumber})…`;

  if (joinGroup.requested) {
    return (
      <div className="why jg-why" role="note">
        <i className="ic ic-warn" aria-hidden="true" />
        <span className="u-f-1">{cleanMessage(joinGroup.reason, `Your swap request already asks for group ${joinGroup.groupNumber}.`)}</span>
        <Link className="btn sm" to={joinGroup.requestId ? `${MY_REQUESTS}?request=${encodeURIComponent(joinGroup.requestId)}` : MY_REQUESTS}>
          View it →
        </Link>
      </div>
    );
  }

  if (!joinGroup.available) {
    return (
      <div className="row jg-row">
        <span className="why" id="jg-why">
          <i className="ic ic-warn" aria-hidden="true" />
          {cleanMessage(joinGroup.reason, 'This group can’t be joined.')}
        </span>
        <button type="button" className="btn pri" disabled aria-describedby="jg-why">
          {label}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="row jg-row">
        <button type="button" className="btn pri" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {label}
        </button>
      </div>
      {open && (
        <JoinGroupModal
          friend={friend}
          groupNumber={joinGroup.groupNumber}
          termId={termId}
          onClose={() => setOpen(false)}
          onDone={(data) => {
            setOpen(false);
            onSent(data);
          }}
          onRefused={onRefused}
        />
      )}
    </>
  );
}

function JoinGroupModal({ friend, groupNumber, termId, onClose, onDone, onRefused }) {
  const [state, setState] = useState('confirm');
  const [error, setError] = useState('');
  const busy = state === 'busy';
  const first = firstName(friend);

  const send = async () => {
    setState('busy');
    setError('');
    try {
      const data = await friendsApi.joinGroup(friend._id, termId || undefined);
      onDone(data);
    } catch (err) {
      setError(cleanMessage(err.message));
      if ([403, 404, 409].includes(err.status)) {
        setState('refused');
        onRefused?.();
        return;
      }
      setState('failed');
    }
  };

  const canSend = state === 'confirm' || state === 'busy' || state === 'failed';

  return (
    <Modal title={`Join ${first}'s group?`} icon="list" onClose={onClose} busy={busy}>
      {canSend && (
        <WhatHappens
          items={[
            { kind: 'w', text: `A swap request for group ${groupNumber} is sent` },
            { kind: 'd', text: `Anyone in ${first}'s group can accept this swap. If ${first} accepts it, you trade groups instead of joining them.` },
            { kind: 'y', text: 'You can see it, or withdraw it, in My swap requests' }
          ]}
        />
      )}

      {(state === 'failed' || state === 'refused') && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col jg-text">
            <b className="px">Could not send it</b>
            <span>{error}</span>
            <span>No swap request was sent.</span>
          </div>
        </div>
      )}

      <div className="row jg-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {canSend ? 'Cancel' : 'Close'}
        </button>
        <span className="sp" />
        {canSend && (
          <button type="button" className="btn pri" onClick={send} disabled={busy}>
            {busy ? 'Sending…' : state === 'failed' ? 'Try again' : 'Send swap request'}
          </button>
        )}
      </div>
    </Modal>
  );
}
