import { useState } from 'react';
import Modal from '../../components/ui/Modal.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';

/*
 * "Suggest a draft" in the schedule builder (POST /api/advisingSchedules/:studentId/suggest-draft).
 * The button is never greyed out: if the server refuses, its reason shows next to the button.
 * A confirm window first, then a result window that lists only the courses it added.
 */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const groupsText = (groups = []) => groups.map((g) => `${g.type} ${g.groupNumber}`).join(' · ');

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
          {s.changed !== false && added.length === 0 && <p className="sbx-m0">No new course was added.</p>}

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
