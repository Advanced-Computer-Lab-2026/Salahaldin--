import Modal from '../ui/Modal.jsx';

/* Rules board, rule 3: the title asks the question; the buttons repeat the verb (Keep … / Delete …). */
export default function Confirm({ title, keepLabel, doLabel, danger = false, busy = false, error, onKeep, onDo, children }) {
  return (
    <Modal title={title} onClose={onKeep} busy={busy}>
      <div className="s3-confirm col u-gap-8">{children}</div>
      {error && (
        <span className="msg-err" role="alert">
          <i className="ic ic-warn" aria-hidden="true" />
          {error}
        </span>
      )}
      <div className="row">
        <button type="button" className="btn" data-autofocus onClick={onKeep} disabled={busy}>
          {keepLabel}
        </button>
        <span className="sp" />
        <button type="button" className={`btn ${danger ? 'dan' : 'pri'}`} onClick={onDo} disabled={busy}>
          {busy ? 'Working…' : doLabel}
        </button>
      </div>
    </Modal>
  );
}
