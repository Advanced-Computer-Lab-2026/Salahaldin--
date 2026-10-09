import { useState } from 'react';
import Window from './ui/Window.jsx';
import Modal from './ui/Modal.jsx';
import { accountsApi } from '../services/accountsApi.js';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../config/navigation.js';

/*
 * Administrator's account switch for one user (req 10): shows whether the account is active and
 * activates or deactivates it after a confirmation. Deactivation never deletes anything.
 *
 * <AccountStatusPanel account={{ id, fullName, isActive }} onChange={(isActive) => ...} />
 *
 * Place it directly in the page (Shell's main area), not inside another window: the confirmation modal is
 * rendered next to the panel, and its overlay must cover the whole app (.win is position: relative).
 */
export default function AccountStatusPanel({ account, onChange, showPerson = false, isSelf = false }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { isActive, fullName } = account;

  const close = () => {
    if (busy) return;
    setConfirming(false);
    setError('');
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await accountsApi.setActive(account.id, !isActive);
      setConfirming(false);
      onChange(data?.user?.isActive ?? !isActive);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Window title="Account" icon="lock" bodyClassName="win-b col">
        {showPerson && (
          <dl className="dl">
            <dt>Name</dt>
            <dd>{fullName}</dd>
            <dt>GUC email</dt>
            <dd>{account.gucEmail || '—'}</dd>
            <dt>Role</dt>
            <dd>
              <span className={`chip ${ROLE_CHIPS[getRoleKey(account)] || ''}`.trim()}>{ROLE_LABELS[getRoleKey(account)] || account.role || '—'}</span>
            </dd>
          </dl>
        )}
        <div className="row wrap" style={{ gap: 12 }}>
          <span className={`chip ${isActive ? 'green' : 'red'}`}>{isActive ? 'Active' : 'Deactivated'}</span>
          <span className="sp" />
          {!isSelf && (
            <button type="button" className={`btn ${isActive ? 'dan' : 'ok'}`} onClick={() => setConfirming(true)}>
              <i className={`ic ic-${isActive ? 'lock' : 'check'}`} aria-hidden="true" />
              {isActive ? 'Deactivate account' : 'Activate account'}
            </button>
          )}
        </div>
        <p className="help" style={{ margin: 0 }}>
          {isSelf
            ? 'This is your own account. You cannot change its status; another Administrator can.'
            : isActive
              ? 'This account can sign in. Deactivating it blocks sign-in but keeps all of its academic, scheduling and audit history.'
              : 'This account cannot sign in or reset its password. All of its history is kept; activate it to let them sign in again.'}
        </p>
      </Window>

      {confirming && (
        <Modal title={isActive ? 'Deactivate account' : 'Activate account'} icon="lock" onClose={close} busy={busy}>
          {isActive ? (
            <>
              <p style={{ margin: 0 }}>
                Deactivate <b>{fullName}</b>?
              </p>
              <ul style={{ margin: 0, paddingLeft: 22 }}>
                <li>They cannot sign in or reset their password.</li>
                <li>If they are signed in now, they are signed out on their next action.</li>
                <li>Nothing is deleted: their academic, scheduling and audit history stays.</li>
              </ul>
              <p className="help" style={{ margin: 0 }}>
                You can activate the account again at any time.
              </p>
            </>
          ) : (
            <p style={{ margin: 0 }}>
              Activate <b>{fullName}</b>? They will be able to sign in again with their current password.
            </p>
          )}

          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                <b className="px">Not changed</b>
                <br />
                {error}
              </div>
            </div>
          )}

          <div className="row">
            <button type="button" className="btn" onClick={close} disabled={busy} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className={`btn ${isActive ? 'dan' : 'ok'}`} onClick={confirm} disabled={busy}>
              <i className={`ic ic-${isActive ? 'lock' : 'check'}`} aria-hidden="true" />
              {busy ? 'Saving…' : isActive ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
