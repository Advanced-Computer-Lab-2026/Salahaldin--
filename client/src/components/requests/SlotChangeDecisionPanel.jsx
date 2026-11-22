import { useRef, useState } from 'react';
import Window from '../ui/Window.jsx';
import Modal from '../ui/Modal.jsx';
import ErrorSummary from '../ui/ErrorSummary.jsx';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './SlotChangeDecisionPanel.css';

/*
 * req 48: the Advisor's or Coordinator's answer to one Pending slot-change request (theme 7.29 decision panel).
 * Approve or Reject are two radio cards. Approve needs the exact replacement group, picked from the same groups
 * req 47 compares (GET /api/slotChangeRequests/:id/alternatives). The response note is optional (theme 7.24).
 * One amber Confirm button, disabled with its reason until everything needed is chosen, then a confirm window
 * that says what will happen. The server checks seats and clashes again and moves the student and both groups'
 * seats in one step (POST /:id/decide).
 *
 * <SlotChangeDecisionPanel data={alternatives reply} onDecided={(row) => ...} onStale={(message) => ...} />
 *   data       the GET /:id/alternatives reply: { request, student, course, type, current, alternatives }
 *   onDecided  after a decision is saved, with the request as the server returns it (status and response)
 *   onStale    when the server says the request or the schedule changed (404 / 409), so the page reloads it
 */

const NOTE_MAX = 1000;
const firstName = (student) => student?.fullName?.split(' ')[0] || 'The student';
const lower = (type) => String(type || '').toLowerCase();

// "lecture group 2", "tutorial 5", "lab 3": the same names the server uses in its messages.
export const groupName = (type, groupNumber) =>
  type === 'Lecture' ? `lecture group ${groupNumber ?? '?'}` : `${lower(type)} ${groupNumber ?? '?'}`;

const sessionText = (s) => `${s.day} ${s.startTime}–${s.endTime}${s.room ? ` · ${s.room}` : ''}`;

// Why a group can't take the student, in one sentence, or '' when it can.
function blockedReason(group) {
  if (group.attachedGroups?.length > 0) {
    const names = group.attachedGroups.map((g) => groupName(g.type, g.groupNumber)).join(' and ');
    const verb = group.attachedGroups.length === 1 ? 'belongs' : 'belong';
    return `the student's ${names} ${verb} to the current lecture group, so the lecture group can't change alone.`;
  }
  if (group.isFull) return 'no seats left.';
  if (group.clashes?.length > 0) {
    const list = group.clashes.map(
      (c) => `${c.courseCode} ${groupName(c.type, c.groupNumber)} (${c.day} ${c.startTime}–${c.endTime})`
    );
    return `clashes with ${list.join(', ')}.`;
  }
  return '';
}

const seatsText = (group) =>
  group.remainingCapacity == null
    ? 'Seats not known'
    : `${group.remainingCapacity} ${group.remainingCapacity === 1 ? 'seat' : 'seats'} left`;

export default function SlotChangeDecisionPanel({ data, onDecided, onStale }) {
  const [decision, setDecision] = useState('');
  const [pickKey, setPickKey] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const summaryRef = useRef(null);

  const type = data.type;
  const courseCode = data.course?.courseCode || 'the course';
  const first = firstName(data.student);
  const groups = data.alternatives || [];
  const keyOf = (g) => `${g.type}-${g.groupNumber}`;
  const picked = groups.find((g) => keyOf(g) === pickKey && !blockedReason(g)) || null;
  const canApprove = groups.some((g) => !blockedReason(g));
  const currentName = groupName(type, data.current?.groupNumber);
  const trimmed = note.trim();

  // The reason the Confirm button can't be pressed yet, or '' when it can.
  let why = '';
  if (!decision) why = 'Pick Approve or Reject first.';
  else if (decision === 'Approved' && !canApprove)
    why = `No other ${lower(type)} can take ${first}. Reject it and explain in the note.`;
  else if (decision === 'Approved' && !picked) why = 'Pick a replacement group first.';
  else if (trimmed.length > NOTE_MAX) why = `Shorten the note to ${NOTE_MAX} characters or fewer.`;

  const confirmLabel = decision === 'Rejected' ? 'Confirm rejection …' : 'Confirm approval …';

  const choose = (value) => {
    setDecision(value);
    setServerError('');
  };

  const send = async () => {
    setBusy(true);
    setServerError('');
    try {
      const body = { decision, ...(trimmed ? { responseNote: trimmed } : {}) };
      if (decision === 'Approved') body.replacementSlotId = picked.sessions[0].slotId;
      const row = await slotChangeRequestsApi.decide(data.request.id, body);
      setConfirming(false);
      setNote('');
      setDecision('');
      setPickKey('');
      onDecided?.(row, decision === 'Approved' ? groupName(type, picked.groupNumber) : null);
    } catch (err) {
      setConfirming(false);
      setServerError(err.message);
      requestAnimationFrame(() => summaryRef.current?.focus());
      if (err.status === 404 || err.status === 409) onStale?.(err.message);
    } finally {
      setBusy(false);
    }
  };

  const options = [
    {
      value: 'Approved',
      label: 'Approve',
      text: `Move ${first} to the ${lower(type)} you pick below. Both groups' seats change at the same time.`
    },
    {
      value: 'Rejected',
      label: 'Reject',
      text: `${first} keeps ${courseCode} ${currentName}. Nothing on the schedule changes.`
    }
  ];

  return (
    <Window title="Your decision" icon="check" bodyClassName="win-b col scd">
      <ErrorSummary ref={summaryRef} title="The decision was not saved" messages={[serverError]} />

      <fieldset className="scd-set">
        <legend className="lbl">Approve or reject</legend>
        <div className="scd-cards">
          {options.map((option) => (
            <label key={option.value} className={`scd-card ${decision === option.value ? 'on' : ''}`.trim()}>
              <input
                type="radio"
                name="scd-decision"
                value={option.value}
                checked={decision === option.value}
                onChange={() => choose(option.value)}
                disabled={busy}
              />
              <span className="col scd-card-t">
                <b className="px">{option.label}</b>
                <span>{option.text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {decision === 'Approved' && (
        <fieldset className="scd-set">
          <legend className="lbl">Replacement {lower(type)}</legend>
          {groups.length === 0 ? (
            <p className="scd-none">
              {courseCode} has no other {lower(type)} open to {first}.
            </p>
          ) : (
            <ul className="col scd-groups">
              {groups.map((group) => {
                const reason = blockedReason(group);
                const id = `scd-g-${keyOf(group)}`;
                return (
                  <li key={keyOf(group)}>
                    <label
                      htmlFor={id}
                      className={`scd-group ${pickKey === keyOf(group) && !reason ? 'on' : ''} ${reason ? 'off' : ''}`.trim()}
                    >
                      <input
                        id={id}
                        type="radio"
                        name="scd-group"
                        value={keyOf(group)}
                        checked={pickKey === keyOf(group) && !reason}
                        onChange={() => setPickKey(keyOf(group))}
                        disabled={busy || Boolean(reason)}
                        aria-describedby={reason ? `${id}-why` : undefined}
                      />
                      <span className="col scd-group-t">
                        <span className="row wrap scd-group-h">
                          <b>
                            {courseCode} {groupName(group.type, group.groupNumber)}
                          </b>
                          <span className={`chip ${group.isFull ? 'red' : 'green'}`}>{seatsText(group)}</span>
                        </span>
                        {(group.sessions || []).map((s) => (
                          <span key={s.slotId}>{sessionText(s)}</span>
                        ))}
                        {reason && (
                          <span id={`${id}-why`} className="scd-why">
                            <i className="ic ic-warn" aria-hidden="true" />
                            Can't pick: {reason}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
      )}

      <div className={`field rnote opt ${trimmed ? 'done' : ''}`.trim()}>
        <label htmlFor="scd-note">
          Response note<span className="rq">Optional</span>
        </label>
        <textarea
          id="scd-note"
          rows={4}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={`Why you approved or rejected. ${first} sees it.`}
          aria-describedby="scd-note-help"
          disabled={busy}
        />
        <span id="scd-note-help" className="help">
          {trimmed.length}/{NOTE_MAX} characters.
        </span>
      </div>

      <div className="row wrap scd-act">
        <span className="sp" />
        {why && (
          <span className="why" id="scd-why">
            <i className="ic ic-warn" aria-hidden="true" />
            {why}
          </span>
        )}
        <button
          type="button"
          className="btn pri"
          disabled={Boolean(why) || busy}
          aria-describedby={why ? 'scd-why' : undefined}
          onClick={() => setConfirming(true)}
        >
          {confirmLabel}
        </button>
      </div>

      {confirming && (
        <Modal
          title={decision === 'Approved' ? 'Approve this request?' : 'Reject this request?'}
          icon="warn"
          onClose={() => setConfirming(false)}
          busy={busy}
        >
          {decision === 'Approved' ? (
            <span>
              {first} moves from {courseCode} {currentName} to {courseCode} {groupName(type, picked.groupNumber)}. Both
              groups' seats change at the same time. The schedule stays Ready for Student Review. {first} is told about
              your decision. This can't be undone.
            </span>
          ) : (
            <span>
              {first} keeps {courseCode} {currentName} and the schedule does not change. {first} is told about your
              decision. This can't be undone.
            </span>
          )}
          <div className="win in">
            <div className="win-b col scd-mnote">
              <span className="lbl">Your response note</span>
              <span className="scd-text">{trimmed || 'No note'}</span>
            </div>
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={send} disabled={busy}>
              {busy ? 'Working…' : decision === 'Approved' ? 'Approve' : 'Reject'}
            </button>
          </div>
        </Modal>
      )}
    </Window>
  );
}

/*
 * The answer once a request is decided: who, when, the replacement (if approved) and the note.
 * <SlotChangeDecisionResult request={row} />   row = a request from the staff list or the decide reply
 */
export function SlotChangeDecisionResult({ request }) {
  const response = request?.response;
  if (!response) return null;
  const approved = response.decision === 'Approved';
  const slot = response.replacementSlot;
  return (
    <Window title="Decision" icon="check" bodyClassName="win-b col scd">
      <span className={`stmp ${approved ? 'g' : 'r'}`}>{response.decision}</span>
      <dl className="dl">
        <dt>Decided by</dt>
        <dd>
          {response.respondedBy?.fullName || 'Unknown'}
          {response.respondedBy?.role ? ` (${response.respondedBy.role})` : ''}
        </dd>
        <dt>Decided on</dt>
        <dd>{response.respondedAt ? formatDateTime(response.respondedAt) : 'Not set'}</dd>
        {approved && (
          <>
            <dt>Moved to</dt>
            <dd>
              {slot
                ? `${request.course?.courseCode || ''} ${groupName(slot.type, slot.groupNumber)}${slot.day ? ` · ${sessionText(slot)}` : ''}`.trim()
                : 'Not set'}
            </dd>
          </>
        )}
        <dt>Response note</dt>
        <dd className="scd-text">{response.note || 'No note'}</dd>
      </dl>
    </Window>
  );
}
