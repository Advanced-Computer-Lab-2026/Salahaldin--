import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { friendsApi } from '../../services/friendsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { firstName } from '../../utils/friends.js';
import './FriendActionModal.css';

// Confirm window for the three friend actions that delete something: decline a request received, cancel a request
// sent, remove a friend. None of them notifies the other student, so nothing here says they are told.
const KINDS = {
  decline: {
    title: 'Decline friend request?',
    call: (row) => friendsApi.decline(row.id),
    items: (name, first) => [
      { kind: 'n', text: `${name} is not added to your friends` },
      { kind: 'y', text: `${first} can send you a new request later` }
    ],
    keep: 'Keep it',
    confirm: 'Decline request',
    busy: 'Declining…',
    failTitle: 'Could not decline it'
  },
  cancel: {
    title: 'Cancel friend request?',
    call: (row) => friendsApi.cancel(row.id),
    items: (name, first) => [
      { kind: 'n', text: `Your request to ${name} is deleted` },
      { kind: 'y', text: `You can send ${first} a new request later` }
    ],
    keep: 'Keep it',
    confirm: 'Cancel request',
    busy: 'Cancelling…',
    failTitle: 'Could not cancel it'
  },
  remove: {
    title: 'Remove friend?',
    call: (row) => friendsApi.remove(row.id),
    items: (name) => [
      { kind: 'n', text: `You and ${name} are no longer friends` },
      { kind: 'n', text: 'Neither of you can see the other’s timetable' },
      { kind: 'y', text: 'Either of you can send a new friend request later' }
    ],
    keep: 'Keep friend',
    confirm: 'Remove friend',
    busy: 'Removing…',
    failTitle: 'Could not remove the friend'
  }
};

export default function FriendActionModal({ kind, row, onClose, onDone, onRefused }) {
  const text = KINDS[kind];
  const [state, setState] = useState('confirm');
  const [error, setError] = useState('');
  const busy = state === 'busy';
  const name = row.friend?.fullName || 'this student';

  const run = async () => {
    setState('busy');
    setError('');
    try {
      await text.call(row);
      onDone(row);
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

  const canRun = state === 'confirm' || state === 'busy' || state === 'failed';

  return (
    <Modal title={text.title} icon="warn" onClose={onClose} busy={busy}>
      {canRun && <WhatHappens items={text.items(name, firstName(row.friend))} footnote="This can't be undone." />}

      {(state === 'failed' || state === 'refused') && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col fam-text">
            <b className="px">{text.failTitle}</b>
            <span>{error}</span>
            <span>{state === 'refused' ? 'Nothing was changed. The lists now show the latest state.' : 'Nothing was changed.'}</span>
          </div>
        </div>
      )}

      <div className="row fam-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {canRun ? text.keep : 'Close'}
        </button>
        <span className="sp" />
        {canRun && (
          <button type="button" className="btn dan" onClick={run} disabled={busy}>
            <i className="ic ic-x" aria-hidden="true" />
            {busy ? text.busy : state === 'failed' ? 'Try again' : text.confirm}
          </button>
        )}
      </div>
    </Modal>
  );
}
