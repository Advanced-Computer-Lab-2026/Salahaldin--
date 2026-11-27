import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/ui/Modal.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import Receipt from '../../components/paper/Receipt.jsx';
import { slotChangeReviewApi, extraHoursRequestsApi } from '../../services/requestsApi.js';
import { activityHistoryApi } from '../../services/activityHistoryApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatTime } from '../../utils/formatDate.js';
import { dayMonth } from '../../utils/swap.js';

const SETTLED = ['Paid', 'Deferred to Next Installment', 'Cancelled', 'Refunded'];
const REASON_MAX = 1000;
const idOf = (value) => (value && typeof value === 'object' ? String(value.id ?? value._id ?? '') : value ? String(value) : '');
const stamp = (value) => (value ? `${dayMonth(value)}, ${formatTime(value)}` : '');
const newest = (rows) => [...rows].sort((a, b) => Date.parse(b.submittedAt || b.createdAt || 0) - Date.parse(a.submittedAt || a.createdAt || 0));
const courseCodes = (request) =>
  (request.courses || [])
    .map((c) => c.course?.courseCode || c.courseCode)
    .filter(Boolean)
    .join(', ');

export function useProcessBlockers(studentId, enabled, reloadKey) {
  const [state, setState] = useState({ status: 'idle', slot: [], extra: [], errors: {} });

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, status: 'loading' }));
    const mine = (r) => idOf(r.student) === String(studentId);
    Promise.allSettled([
      slotChangeReviewApi.list({ signal: controller.signal }),
      extraHoursRequestsApi.list({ signal: controller.signal })
    ]).then(([slot, extra]) => {
      if (controller.signal.aborted) return;
      const slotRows = slot.status === 'fulfilled' ? (slot.value?.requests || []).filter(mine) : [];
      const extraRaw = extra.status === 'fulfilled' ? extra.value : null;
      const extraRows = (Array.isArray(extraRaw) ? extraRaw : extraRaw?.requests || []).filter(mine);
      setState({
        status: 'ready',
        slot: newest(slotRows),
        extra: newest(extraRows),
        errors: {
          slot: slot.status === 'rejected' ? cleanMessage(slot.reason?.message) : '',
          extra: extra.status === 'rejected' ? cleanMessage(extra.reason?.message) : ''
        }
      });
    });
    return () => controller.abort();
  }, [studentId, enabled, reloadKey]);

  const pendingSlots = state.slot.filter((r) => r.status === 'Pending');
  const waiting = state.extra.filter((r) => r.coordinatorDecision === 'Pending');
  const unpaid = state.extra.filter((r) => r.coordinatorDecision === 'Approved' && !SETTLED.includes(r.settlementStatus));
  return { ...state, pendingSlots, waiting, unpaid };
}

export function blockerText(blockers, name) {
  if (blockers.pendingSlots.length) return 'answer the pending slot-change request first.';
  if (blockers.waiting.length) return "wait for the coordinator's decision on the extra hours.";
  if (blockers.unpaid.length) {
    return /fail/i.test(blockers.unpaid[0].settlementStatus || '')
      ? `wait for ${name}'s extra-hours payment to go through, or be deferred.`
      : `wait for ${name} to choose how to pay for the extra hours.`;
  }
  return '';
}

export function BeforeProcessing({ draft, blockers, name, slotPath, extraPath }) {
  const slot = blockers.pendingSlots[0];
  const waiting = blockers.waiting[0];
  const unpaid = blockers.unpaid[0];
  const failed = unpaid && /fail/i.test(unpaid.settlementStatus || '');
  const loading = blockers.status !== 'ready';
  const rows = [
    {
      key: 'rev',
      ok: true,
      title: `${name} has reviewed this version`,
      text: draft.readyForReviewAt
        ? `Marked ready for ${name}'s review on ${stamp(draft.readyForReviewAt)}.`
        : `Marked ready for ${name}'s review. The server checks it again when you process.`
    },
    {
      key: 'slot',
      ok: !slot,
      later: loading || Boolean(blockers.errors.slot),
      title: slot
        ? `${blockers.pendingSlots.length} slot-change ${blockers.pendingSlots.length === 1 ? 'request is' : 'requests are'} pending`
        : 'No slot-change request is pending',
      text: slot
        ? `${name} asked to change the ${slot.course?.courseCode || ''} ${String(slot.currentSlot?.type || 'slot').toLowerCase()} on ${dayMonth(slot.submittedAt)}. Answer it first.`
        : blockers.errors.slot
          ? `Could not check: ${blockers.errors.slot} The server checks it again when you process.`
          : loading
            ? 'Checking…'
            : `All of ${name}'s requests are answered.`,
      go: slot ? { label: 'Answer it →', to: slotPath(slot.id) } : null
    },
    {
      key: 'ext',
      ok: !waiting,
      later: loading || Boolean(blockers.errors.extra),
      title: waiting ? 'An extra-hours request waits for the coordinator' : 'No extra-hours request waits for the coordinator',
      text: waiting
        ? `Sent on ${dayMonth(waiting.createdAt || waiting.submittedAt)}${courseCodes(waiting) ? ` for ${courseCodes(waiting)}` : ''}. Processing waits for the decision.`
        : blockers.errors.extra
          ? `Could not check: ${blockers.errors.extra} The server checks it again when you process.`
          : loading
            ? 'Checking…'
            : 'Nothing to decide.',
      go: waiting ? { label: 'See the request →', to: extraPath(idOf(waiting)) } : null
    },
    {
      key: 'pay',
      ok: !unpaid,
      later: loading || Boolean(blockers.errors.extra),
      title: unpaid
        ? failed
          ? `${name}'s payment for the extra hours did not go through`
          : `${name} hasn't chosen how to pay for the extra hours`
        : 'Approved extra hours are paid or deferred',
      text: unpaid
        ? failed
          ? `The payment failed. ${name} must pay again or defer it.`
          : `The coordinator approved them${unpaid.respondedAt ? ` on ${dayMonth(unpaid.respondedAt)}` : ''}. ${name} must pay now or add them to the next installment.`
        : loading
          ? 'Checking…'
          : 'Nothing is waiting for a payment.',
      go: unpaid ? { label: 'See the request →', to: extraPath(idOf(unpaid)) } : null
    },
    {
      key: 'val',
      later: true,
      title: 'No blocking validation issues',
      text: 'Checked again when you process. If something changed since the review, the reason is shown and nothing is processed.'
    }
  ];

  const [showRest, setShowRest] = useState(false);
  const classOf = (row) => {
    const bad = !row.later && row.ok === false;
    return bad ? 'no' : row.later && row.ok !== false ? 'later' : row.ok === false ? 'no' : '';
  };
  const blocking = rows.filter((row) => classOf(row) === 'no');
  const rest = rows.filter((row) => classOf(row) !== 'no');
  const passedCount = rest.filter((row) => classOf(row) === '').length;
  const renderRow = (row) => {
    const cls = classOf(row);
    return (
      <div key={row.key} className={`sbx-ckr ${cls}`.trim()} role="listitem">
        <span className="sbx-ckm" aria-hidden="true">
          {cls === 'no' ? '✕' : cls === 'later' ? '…' : '✓'}
        </span>
        <span>
          <b>{row.title}</b>
          <span className="sub">{row.text}</span>
        </span>
        {row.go && cls === 'no' ? (
          <Link className="btn sm" to={row.go.to}>
            {row.go.label}
          </Link>
        ) : (
          <span />
        )}
      </div>
    );
  };

  return (
    <div className="sbx-chk" role="list" aria-label="Before processing">
      {/* Only what blocks is listed; checks that passed or run at processing sit behind one line. */}
      {blocking.map(renderRow)}
      {rest.length > 0 && (
        <div className="sbx-ckr sbx-ckrest" role="listitem">
          <span className="sbx-ckm" aria-hidden="true">
            ✓
          </span>
          <span>
            <b>
              {blocking.length ? `${rest.length} more ${rest.length === 1 ? 'check' : 'checks'}` : `All ${rest.length} checks`}
              {passedCount === rest.length ? ' passed' : ` · ${passedCount} passed, ${rest.length - passedCount} checked when you process`}
            </b>
          </span>
          <button type="button" className="btn sm" aria-expanded={showRest} onClick={() => setShowRest((v) => !v)}>
            {showRest ? 'Hide' : 'Show'}
          </button>
        </div>
      )}
      {showRest && rest.map(renderRow)}
    </div>
  );
}

function processFailure(err, name) {
  if (err.status === 409 && err.data?.validation) {
    return {
      title: 'Blocking issues found',
      text: 'Nothing was processed. Fix these in the builder, then mark it ready again:',
      issues: (err.data.validation.issues || []).filter((i) => i.blocking !== false).map((i) => cleanMessage(i.message)),
      retry: false
    };
  }
  if (err.status === 409 && /slot-change/i.test(err.message || '')) {
    return { title: 'A slot-change request just arrived', text: `${name} sent a request while you were confirming. Answer it first; nothing was processed.`, retry: false, reload: true };
  }
  if (err.status === 409 && /changed|meanwhile/i.test(err.message || '')) {
    return { title: 'The schedule changed meanwhile', text: 'Someone else changed it while you were confirming. It was reloaded; check it and try again.', retry: false, reload: true };
  }
  if (err.status === 0 || err.status >= 500) return { title: 'Could not process', text: 'The server did not respond. Nothing was processed.', retry: true };
  return { title: 'Could not process', text: `${cleanMessage(err.message)} Nothing was processed.`, retry: false, reload: err.status === 409 };
}

export function ProcessModal({ studentId, draft, name, onClose, onDone, onReload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const version = draft.version ?? 1;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await draftSchedulesApi.process(studentId, draft.termId || undefined);
      onDone(result);
    } catch (err) {
      const failure = processFailure(err, name);
      setError(failure);
      if (failure.reload) onReload();
    } finally {
      setBusy(false);
    }
  };

  const closed = error && !error.retry;
  return (
    <Modal title={`Process ${name}'s schedule?`} icon="check" onClose={onClose} busy={busy}>
      <WhatHappens
        items={[
          { kind: 'y', text: `The schedule becomes final as version ${version}` },
          { kind: 'y', text: `${name} gets an alert and can view and download it` },
          { kind: 'n', text: `${name} can't ask for slot changes any more` },
          { kind: 'd', text: 'It is recorded in the schedule history with your name' }
        ]}
        footnote="To change it later, reopen it with a reason."
      />
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g6">
            <b className="px">{error.title}</b>
            <span>{error.text}</span>
            {error.issues?.length > 0 && (
              <ul className="sbp-issues">
                {error.issues.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      <div className="row mdl-f">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          {closed ? 'Close' : 'Go back'}
        </button>
        <span className="sp" />
        {!closed && (
          <button type="button" className="btn pri" onClick={run} disabled={busy}>
            {busy ? 'Processing…' : error?.retry ? 'Try again' : 'Process schedule'}
          </button>
        )}
      </div>
    </Modal>
  );
}

export function useProcessedBy(studentId, enabled, isCoordinator, reloadKey) {
  const [entry, setEntry] = useState(null);
  useEffect(() => {
    if (!enabled || !isCoordinator) {
      setEntry(null);
      return undefined;
    }
    const controller = new AbortController();
    activityHistoryApi
      .forStudent(studentId, { action: 'Processed' }, { signal: controller.signal })
      .then((entries) => {
        const list = (Array.isArray(entries) ? entries : []).filter((e) => e.action === 'Processed');
        list.sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0));
        setEntry(list[0] || null);
      })
      .catch(() => setEntry(null));
    return () => controller.abort();
  }, [studentId, enabled, isCoordinator, reloadKey]);
  return entry;
}

export function ProcessedPanel({ draft, student, name, entry, processedAt, coursesLine }) {
  const version = draft.version ?? entry?.scheduleVersion ?? 1;
  const when = processedAt || draft.processedAt || entry?.date;
  const by = entry?.performedBy;
  return (
    <div className="sbp-g">
      <Receipt
        title="Schedule processed"
        number={`${draft.term ? `${draft.term.season} ${draft.term.year}` : ''} · v${version}`}
        rows={[
          ['Student', [student?.fullName, student?.studentId].filter(Boolean).join(' · ') || '—'],
          ['Courses', coursesLine],
          ['Processed on', when ? stamp(when) : '—'],
          ['Recorded in', 'Schedule history']
        ]}
        signature={by ? { name: by.fullName, role: /coordinator/i.test(by.role || '') ? 'Coordinator' : 'Advisor' } : null}
        stamp={{ tone: 'g', text: 'Processed' }}
      />
      <WhatHappens
        title={`What ${name} sees now`}
        items={[
          { kind: 'y', text: 'The final schedule, to view and download' },
          { kind: 'y', text: 'An alert that it is processed' },
          { kind: 'n', text: 'No more slot-change requests' }
        ]}
        footnote={`To change it, reopen it with a reason. It goes back to Draft as version ${version + 1}.`}
      />
    </div>
  );
}

export function ReopenModal({ studentId, draft, name, onClose, onDone, onAlready }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const version = draft.version ?? 1;
  const filled = reason.trim().length > 0;
  const tooLong = reason.length > REASON_MAX;

  const run = async () => {
    if (!filled || tooLong || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await draftSchedulesApi.reopen(studentId, draft.termId || undefined, reason.trim());
      onDone(result, reason.trim());
    } catch (err) {
      if (err.status === 409) {
        onAlready(cleanMessage(err.message));
        return;
      }
      setError(
        err.status === 0 || err.status >= 500
          ? { title: 'Could not reopen', text: 'The server did not respond. It is still processed.', retry: true }
          : { title: 'Could not reopen', text: cleanMessage(err.message), retry: false }
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Reopen ${name}'s schedule?`} icon="warn" onClose={onClose} busy={busy}>
      <WhatHappens
        items={[
          { kind: 'd', text: `It goes back to Draft as version ${version + 1}` },
          { kind: 'n', text: `${name} can't see it until you mark it ready for review again` },
          { kind: 'y', text: 'Courses, slots and seats stay as they are' }
        ]}
        footnote={`${name} gets an alert with your reason.`}
      />
      <div className={`field rnote req ${filled ? 'done' : ''}`.trim()}>
        <label htmlFor="sbp-reason">
          Reason<span className="rq">Required</span>
        </label>
        <textarea
          id="sbp-reason"
          className="inp area"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-required="true"
          aria-describedby="sbp-reason-n"
        />
        <span className="hint" id="sbp-reason-n">
          {reason.length} / {REASON_MAX}
        </span>
      </div>
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g6">
            <b className="px">{error.title}</b>
            <span>{error.text}</span>
          </div>
        </div>
      )}
      <div className="row mdl-f">
        <button type="button" className="btn" onClick={onClose} disabled={busy} data-autofocus>
          Keep it processed
        </button>
        <span className="sp" />
        {(!filled || tooLong) && (
          <span className="why" id="sbp-why">
            <i className="ic ic-warn" aria-hidden="true" />
            {tooLong ? 'The reason is over 1,000 characters' : 'Write the reason first'}
          </span>
        )}
        <button
          type="button"
          className="btn dan"
          onClick={run}
          disabled={busy || !filled || tooLong}
          aria-describedby={!filled || tooLong ? 'sbp-why' : undefined}
        >
          {busy ? 'Reopening…' : error?.retry ? 'Try again' : 'Reopen schedule'}
        </button>
      </div>
    </Modal>
  );
}
