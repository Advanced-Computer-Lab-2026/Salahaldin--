import { useState } from 'react';
import { Link } from 'react-router-dom';
import Fold from '../paper/Fold.jsx';
import IdCard, { initialsOf } from '../paper/IdCard.jsx';
import Modal from '../ui/Modal.jsx';
import Receipt from '../paper/Receipt.jsx';
import Slip from '../paper/Slip.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './Decide.css';

export const NOTE_MAX = 1000;

export function Split({ decided = false, children }) {
  return <div className={`dq-split ${decided ? 'rv2' : ''}`.trim()}>{children}</div>;
}

export function Pane({ title, children }) {
  return (
    <section className="dq-pane" aria-label={title}>
      <h2 className="dq-ph3">{title}</h2>
      <div className="dq-pb">{children}</div>
    </section>
  );
}

function Note({ id, value, onChange, placeholder, counter }) {
  return (
    <div className={`field rnote req ${value.trim() ? 'done' : ''}`.trim()}>
      <label htmlFor={id}>
        Response note<span className="rq">Required</span>
      </label>
      <textarea
        id={id}
        className="inp area"
        placeholder={placeholder}
        value={value}
        aria-required="true"
        aria-describedby={counter ? `${id}-n` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {counter && (
        <span className="hint" id={`${id}-n`}>
          {value.length} / {NOTE_MAX}
        </span>
      )}
    </div>
  );
}

const noteWhy = (note) => (!note.trim() ? 'Write a response note first' : note.length > NOTE_MAX ? 'Shorten the note to 1,000 characters' : '');

function SaveError({ error }) {
  if (!error) return null;
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-6">
        <b className="px">Could not save the decision</b>
        <span>{error}</span>
      </div>
    </div>
  );
}

export function DecisionPane({ id, approveText, rejectText, approveBlocked, placeholder, onDecide }) {
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const why = !pick ? 'Choose Approve or Reject' : noteWhy(note);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await onDecide(pick, note.trim());
      setConfirming(false);
    } catch (err) {
      setError(cleanMessage(err.message, 'The server did not respond. Nothing was changed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pane title="Your decision">
      <div className="dq-radios" role="radiogroup" aria-label="Your decision">
        {[
          ['Approved', 'Approve', approveText],
          ['Rejected', 'Reject', rejectText]
        ].map(([value, label, text]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={pick === value}
            className={`radio ${pick === value ? 'on' : ''}`.trim()}
            disabled={value === 'Approved' && Boolean(approveBlocked)}
            aria-describedby={value === 'Approved' && approveBlocked ? `${id}-blocked` : undefined}
            onClick={() => setPick(value)}
          >
            <span className="dot" aria-hidden="true" />
            <span>
              <b>{label}</b>
              {text}
            </span>
          </button>
        ))}
      </div>
      {approveBlocked && (
        <span className="why" id={`${id}-blocked`}>
          <i className="ic ic-warn" aria-hidden="true" />
          {approveBlocked}
        </span>
      )}
      <Note id={`${id}-note`} value={note} onChange={setNote} placeholder={placeholder} />
      <div className="row dq-go">
        {why ? (
          <>
            <span className="why" id={`${id}-why`}>
              <i className="ic ic-warn" aria-hidden="true" />
              {why}
            </span>
            <button type="button" className="btn pri" disabled aria-describedby={`${id}-why`}>
              Confirm…
            </button>
          </>
        ) : (
          <button type="button" className="btn pri" aria-haspopup="dialog" onClick={() => setConfirming(true)}>
            Confirm {pick === 'Approved' ? 'approval' : 'rejection'}…
          </button>
        )}
      </div>
      {confirming && (
        <Modal title="Confirm your decision" icon="warn" onClose={() => setConfirming(false)} busy={busy}>
          <span>
            {pick === 'Approved' ? 'Approve this request?' : 'Reject this request?'} It is recorded with your name and response note and can't be edited.
          </span>
          <SaveError error={error} />
          <div className="row mdl-f">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy} data-autofocus>
              Go back
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={confirm} disabled={busy}>
              {busy ? 'Saving…' : error ? 'Try again' : 'Confirm'}
            </button>
          </div>
        </Modal>
      )}
    </Pane>
  );
}

export function ConfirmWindow({ id, title, items, footnote, placeholder, okLabel, okTone, onClose, onDecide }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const why = noteWhy(note);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await onDecide(note.trim());
    } catch (err) {
      setError(cleanMessage(err.message, 'The server did not respond. Nothing was changed.'));
      setBusy(false);
    }
  };

  return (
    <Modal title={title} icon="warn" onClose={onClose} busy={busy}>
      <WhatHappens items={items} footnote={footnote} />
      <Note id={`${id}-note`} value={note} onChange={setNote} placeholder={placeholder} counter />
      <SaveError error={error} />
      <div className="row mdl-f">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          Go back
        </button>
        <span className="sp" />
        {why && (
          <span className="why" id={`${id}-why`}>
            <i className="ic ic-warn" aria-hidden="true" />
            {why}
          </span>
        )}
        <button type="button" className={`btn ${okTone}`} onClick={confirm} disabled={busy || Boolean(why)} aria-describedby={why ? `${id}-why` : undefined}>
          {busy ? 'Saving…' : error ? 'Try again' : okLabel}
        </button>
      </div>
    </Modal>
  );
}

export function DecidedPane({ receipt, note, foot }) {
  return (
    <Pane title="Decision">
      <Receipt {...receipt} />
      {note && (
        <Slip head="Response note" tone="rep">
          {note}
        </Slip>
      )}
      {foot && <span className="mut dq-foot">{foot}</span>}
    </Pane>
  );
}

export function CourseCard({ code, title, lines }) {
  return (
    <div className="dq-ccard">
      <span className="dq-cc">{code}</span>
      <span className="dq-cb">
        <b>{title}</b>
        {lines.filter(Boolean).map((line, i) => (
          <span key={line} className={i > 0 ? 'mut' : undefined}>
            {line}
          </span>
        ))}
      </span>
    </div>
  );
}

export const firstName = (name, fallback = 'the student') => String(name || fallback).split(/\s+/)[0];

export function StudentFold({ foldId, student, summary, advisorName }) {
  const info = summary?.student || {};
  const major = info.major || student?.major;
  const semester = info.currentSemester ?? student?.currentSemester;
  const hours = info.completedHours;
  const reason = summary?.advisingReason;
  const line = [[major, semester].filter((x) => x != null && x !== '').join(' '), hours != null && `${hours} hours`, reason && reason.toLowerCase()]
    .filter(Boolean)
    .join(' · ');
  const id = student?.id || student?._id;
  return (
    <Fold
      id={foldId}
      defaultOpen={false}
      title="Student"
      summary={line || student?.fullName}
      right={
        id && (
          <>
            <Link className="btn sm" to={`/coordinator/people/${id}`}>
              Advising details →
            </Link>
            <Link className="btn sm" to={`/coordinator/people/${id}/records`}>
              Academic history →
            </Link>
          </>
        )
      }
    >
      <div className="dq-stug">
        <IdCard
          name={student?.fullName || 'Unknown student'}
          initials={initialsOf(student?.fullName)}
          role="Advising student"
          rows={[
            ['ID', student?.studentId || '—'],
            ['Major', [major, semester != null && `semester ${semester}`].filter(Boolean).join(' · ') || '—'],
            ['Standing', info.academicStanding || '—'],
            ['Advising reason', reason || '—'],
            ['Advisor', advisorName || '—'],
            ['Completed', [hours != null && `${hours} hours`, info.gpa != null && `GPA ${info.gpa}`].filter(Boolean).join(' · ') || '—']
          ]}
        />
      </div>
    </Fold>
  );
}
