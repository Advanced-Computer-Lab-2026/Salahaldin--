import { useRef, useState } from 'react';
import Modal from '../ui/Modal.jsx';
import NoteField from '../ui/NoteField.jsx';
import ErrorSummary from '../ui/ErrorSummary.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import Timeline from '../paper/Timeline.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { saveFile } from '../../utils/saveFile.js';
import {
  NOTE_MAX,
  clockOf,
  range12,
  dateKey,
  dayTitle,
  googleCalendarUrl,
  historyEvents,
  icsFile,
  icsName,
  statusChip,
  statusLabel,
  untilText
} from '../../utils/appointments.js';

export function StatusChip({ status }) {
  return <span className={statusChip(status)}>{statusLabel(status)}</span>;
}

// The appointment as a ticket stub: when, where and with whom. `with` is the other person.
export function AppointmentStub({ appointment, withLabel, withName, withSub, showUntil = false }) {
  const key = dateKey(appointment.startAt);
  return (
    <div className="stub ap-stub" role="group" aria-label={`Appointment on ${dayTitle(key)}`}>
      <span className="ap-stub-when">
        <small>{dayTitle(key)}</small>
        <b>
          {range12(clockOf(appointment.startAt), clockOf(appointment.endAt))}
        </b>
        {showUntil && <span className="ap-stub-sub">{untilText(appointment.startAt)}</span>}
      </span>
      <span className="grow">
        <small>{withLabel}</small>
        <span className="ap-stub-name">{withName}</span>
        {withSub && <span className="ap-stub-sub">{withSub}</span>}
      </span>
      <span>
        <small>Where</small>
        <span className="ap-stub-name">{appointment.officeLocation}</span>
      </span>
    </div>
  );
}

// Add a confirmed appointment to the person's own calendar: Google Calendar (a prefilled event) or an .ics file
// for Outlook / Apple Calendar. Both carry a reminder the day before.
export function AddToCalendar({ appointment, viewer = 'student', small = true, compact = false }) {
  const cls = `btn ${small ? 'sm' : ''}`.trim();
  return (
    <span className="row ap-cal" role="group" aria-label="Add to my calendar">
      <a className={cls} href={googleCalendarUrl(appointment, viewer)} target="_blank" rel="noreferrer noopener" aria-label={compact ? "Add to Google Calendar" : undefined}>
        <i className="ic ic-cal" aria-hidden="true" />
        {compact ? 'Google' : 'Google Calendar'}
      </a>
      <button
        type="button"
        className={cls}
        onClick={() => saveFile(icsFile(appointment, viewer), icsName(appointment))}
        title="For Outlook or Apple Calendar"
        aria-label={compact ? 'Download .ics calendar file' : undefined}
      >
        <i className="ic ic-dn" aria-hidden="true" />
        .ics file
      </button>
    </span>
  );
}

export function History({ appointment, label = 'What happened' }) {
  const events = historyEvents(appointment);
  if (events.length === 0) return <p className="mut u-m-0">No history yet.</p>;
  return <Timeline label={label} events={events} />;
}

// A confirm window for one appointment action, with an optional (or required) message to the other person.
export function ActionModal({
  title,
  icon,
  intro,
  children,
  messageLabel,
  messageRequired = false,
  placeholder,
  defaultMessage = '',
  happens = [],
  confirmLabel,
  busyLabel = 'Saving…',
  danger = false,
  onConfirm,
  onClose
}) {
  const [message, setMessage] = useState(defaultMessage);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef(null);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const text = message.trim();
    if (messageLabel && messageRequired && !text) {
      setError(`${messageLabel}: write a short message.`);
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    if (text.length > NOTE_MAX) {
      setError(`${messageLabel}: keep it under ${NOTE_MAX} characters.`);
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onConfirm(text);
    } catch (err) {
      setError(cleanMessage(err.message));
      setBusy(false);
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  return (
    <Modal title={title} icon={icon} onClose={onClose} busy={busy} className="ap-modal">
      <form className="col ap-form" onSubmit={submit} noValidate>
        <ErrorSummary ref={summaryRef} messages={[error]} title="It didn't go through" />
        {intro && <p className="u-m-0">{intro}</p>}
        {children}
        {messageLabel && (
          <NoteField
            id="ap-action-msg"
            label={messageLabel}
            required={messageRequired}
            value={message}
            onChange={setMessage}
            placeholder={placeholder}
            maxLength={NOTE_MAX}
            rows={3}
            disabled={busy}
          />
        )}
        {happens.length > 0 && <WhatHappens items={happens} />}
        <div className="row mdl-f">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Back
          </button>
          <button type="submit" className={`btn ${danger ? 'dan' : 'pri'}`} disabled={busy} data-autofocus={messageLabel ? undefined : true}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Loading / failure blocks in the page's own words.
export function Loading({ what }) {
  return (
    <div className="col ap-state" role="status">
      <p className="px u-m-0">
        {`Loading ${what}`}
        <span className="cur" />
      </p>
    </div>
  );
}

export function LoadFailed({ what, error, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{`Could not load ${what}`}</b>
        <span>{error}</span>
        {onRetry && (
          <div>
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
