import { useRef, useState } from 'react';
import Window from '../ui/Window.jsx';
import Field from '../ui/Field.jsx';
import Modal from '../ui/Modal.jsx';
import ErrorSummary from '../ui/ErrorSummary.jsx';

/*
 * The Coordinator's decision box (req 69, 109, 113): a required response note, then one button per
 * decision. Each decision opens a confirmation modal that states its consequence (THEME.md 9:
 * irreversible actions are confirmed). The note is validated on submit, with the error summary
 * plus the inline message (THEME.md 7.5).
 *
 * Props:
 *   idPrefix
 *   options   [{ value, label, tone: 'ok' | 'dan', icon, consequence }]
 *   intro     one sentence above the note
 *   noteHelp  help text under the note, e.g. who will read it
 *   blocked   { value: reason } — a decision that cannot be made right now, with the reason shown
 *   onDecide(value, responseNote) -> Promise; rejects with an Error whose message is shown
 */

const NOTE_MAX = 1000;

export default function DecisionPanel({ idPrefix, options, intro, noteHelp = 'Required.', blocked = {}, onDecide }) {
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [serverError, setServerError] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef(null);
  const noteId = `${idPrefix}-note`;

  const validate = () => {
    const text = note.trim();
    if (!text) return 'Write a response note that explains your decision.';
    if (text.length > NOTE_MAX) return `Shorten the note to ${NOTE_MAX} characters or fewer.`;
    return '';
  };

  const start = (option) => {
    setServerError('');
    const problem = validate();
    setNoteError(problem);
    if (problem) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setConfirming(option);
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await onDecide(confirming.value, note.trim());
      setConfirming(null);
    } catch (err) {
      setConfirming(null);
      setServerError(err.message);
      requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Window title="Your decision" icon="check" bodyClassName="win-b col" footer={
      <>
        <span className="mut">Your decision is recorded with your name and cannot be edited.</span>
        <span className="sp" />
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`btn ${option.tone}`}
            onClick={() => start(option)}
            disabled={busy || Boolean(blocked[option.value])}
            aria-describedby={blocked[option.value] ? `${idPrefix}-${option.value}-why` : undefined}
          >
            <i className={`ic ic-${option.icon}`} aria-hidden="true" />
            {option.label}
          </button>
        ))}
      </>
    }>
      <ErrorSummary
        ref={summaryRef}
        fieldErrors={noteError ? [{ id: noteId, text: noteError }] : []}
        messages={[serverError]}
      />
      {intro && <span>{intro}</span>}
      <Field
        id={noteId}
        label="Response note"
        as="textarea"
        rows={4}
        maxLength={NOTE_MAX}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
          if (noteError) setNoteError('');
        }}
        help={`${noteHelp} ${note.trim().length}/${NOTE_MAX} characters.`}
        error={noteError}
      />
      {options
        .filter((option) => blocked[option.value])
        .map((option) => (
          <div key={option.value} className="alert warn" id={`${idPrefix}-${option.value}-why`} role="status">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">{option.label} is not possible</b>
              <span>{blocked[option.value]}</span>
            </div>
          </div>
        ))}

      {confirming && (
        <Modal title={`Confirm: ${confirming.label}`} icon="warn" onClose={() => setConfirming(null)} busy={busy}>
          <span>{confirming.consequence}</span>
          <div className="win in">
            <div className="win-b col" style={{ gap: 6 }}>
              <span className="lbl">Your response note</span>
              <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note.trim()}</span>
            </div>
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirming(null)} disabled={busy} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className={`btn ${confirming.tone}`} onClick={confirm} disabled={busy}>
              <i className={`ic ic-${confirming.icon}`} aria-hidden="true" />
              {busy ? 'Saving…' : confirming.label}
            </button>
          </div>
        </Modal>
      )}
    </Window>
  );
}
