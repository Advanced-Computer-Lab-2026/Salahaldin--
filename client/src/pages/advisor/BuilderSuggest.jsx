import { useState } from 'react';
import Modal from '../../components/ui/Modal.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';

/*
 * "Suggest a draft" in the schedule builder (POST /api/advisingSchedules/:studentId/suggest-draft).
 * The button is never greyed out: if the server refuses, its reason shows next to the button.
 * A confirm window first, then a result window with what was added, what was left out and why.
 */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const groupsText = (groups = []) => groups.map((g) => `${g.type} ${g.groupNumber}`).join(' · ');

const NOT_ADDED = {
  NO_HOURS_LEFT: 'No hours left',
  NEEDS_EXTRA_HOURS: 'Needs paid or deferred extra hours',
  NO_WORKABLE_GROUPS: 'No groups with seats that fit',
  DAY_OFF_KEPT: 'Would cost a day off',
  BACHELOR_PROJECT_LIMIT: 'Bachelor project limits',
  INVALID_CREDIT_HOURS: 'Its credit hours are not set'
};

export default function SuggestDraft({ studentId, termId, name, disabled = false, onSuggested }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const open = () => {
    if (disabled) return;
    setWhy('');
    setError('');
    setAsking(true);
  };

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await draftSchedulesApi.suggest(studentId, termId || undefined);
      setAsking(false);
      setResult(data?.suggestion || {});
      onSuggested(data?.schedule, data?.suggestion || {});
    } catch (err) {
      if (err.status === 409 || err.status === 404 || err.status === 403) {
        setAsking(false);
        setWhy(err.message);
      } else {
        setError(`${err.message} Nothing was changed.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const s = result || {};
  const added = s.added || [];
  const slotted = s.slotsAssigned || [];
  const notAdded = s.notAdded || [];
  const unplaced = s.unplaced || [];
  const misses = s.preferenceMisses || [];
  const warnings = s.warnings || [];
  const hours = s.creditHours;
  const days = s.days;
  const countLine = [
    plural(added.length, 'course added', 'courses added'),
    hours ? `${hours.before} → ${hours.after} h` : null,
    days ? plural(days.off?.length ?? 0, 'day off', 'days off') : null
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <span className="row sb-g8 sbs-wrap">
        {why && (
          <span className="why" id="sbs-why" role="alert">
            <i className="ic ic-warn" aria-hidden="true" />
            {why}
          </span>
        )}
        <button type="button" className="btn sm" aria-haspopup="dialog" aria-describedby={why ? 'sbs-why' : undefined} onClick={open}>
          <i className="ic ic-grid" aria-hidden="true" />
          Suggest a draft
        </button>
      </span>

      {asking && (
        <Modal title={`Suggest a draft for ${name}?`} icon="grid" onClose={() => setAsking(false)} busy={busy}>
          <p className="sbx-m0">
            Adds {name}&apos;s mandatory courses first, then fills the remaining hours with groups that have seats, don&apos;t clash and follow {name}&apos;s
            preferences. Nothing already in the draft is removed.
          </p>
          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <div className="row sb-g12 sbx-end">
            <button type="button" className="btn" onClick={() => setAsking(false)} disabled={busy} data-autofocus>
              Keep it as it is
            </button>
            <button type="button" className="btn pri" onClick={run} disabled={busy}>
              {busy ? 'Suggesting…' : 'Suggest a draft'}
            </button>
          </div>
        </Modal>
      )}

      {result && (
        <Modal title={s.changed === false ? 'Nothing to add' : 'Draft suggested'} icon="check" onClose={() => setResult(null)}>
          <p className="sbx-m0 sbs-count">
            <b>{countLine}</b>
          </p>
          {s.changed === false && <p className="sbx-m0">The draft already had everything that fits. Nothing was changed.</p>}

          {added.length > 0 && (
            <section className="sbs-sec">
              <h4>Added</h4>
              <ul className="sbs-list">
                {added.map((c) => (
                  <li key={c.courseId}>
                    <b>{c.courseCode}</b>
                    {c.isMandatory && <span className="chip amber">Mandatory</span>}
                    <span>{groupsText(c.groups) || `${c.creditHours} h`}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {slotted.length > 0 && (
            <section className="sbs-sec">
              <h4>Groups chosen for courses already in the draft</h4>
              <ul className="sbs-list">
                {slotted.map((c) => (
                  <li key={c.courseId}>
                    <b>{c.courseCode}</b>
                    <span>{groupsText(c.groups)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(notAdded.length > 0 || unplaced.length > 0) && (
            <section className="sbs-sec">
              <h4>Not added</h4>
              <ul className="sbs-list">
                {unplaced.map((c) => (
                  <li key={`u-${c.courseId}`}>
                    <b>{c.courseCode}</b>
                    <span>No groups fit: {c.reason}</span>
                  </li>
                ))}
                {notAdded.map((c) => (
                  <li key={`n-${c.courseId}`}>
                    <b>{c.courseCode}</b>
                    <span>{NOT_ADDED[c.code] || c.reason}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {misses.length > 0 && (
            <section className="sbs-sec">
              <h4>Preferences missed</h4>
              <ul className="sbs-list">
                {misses.map((m, i) => (
                  <li key={`${m.courseCode}-${m.type}-${i}`}>
                    <span>{m.message}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {warnings.length > 0 && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col sb-g6">
                {warnings.map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
            </div>
          )}

          <div className="row sb-g12 sbx-end">
            <button type="button" className="btn pri" onClick={() => setResult(null)} data-autofocus>
              Review the draft
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
