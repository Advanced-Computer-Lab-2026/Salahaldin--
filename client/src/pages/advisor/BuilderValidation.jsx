import { useEffect, useState } from 'react';
import BuilderBlock from './BuilderBlock.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeValidation } from '../../utils/draftSchedule.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDateTime } from '../../utils/formatDate.js';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const CHECKS = [
  { name: 'Slots', kinds: ['Missing slot', 'Slots'] },
  { name: 'Clashes', kinds: ['Clash'] },
  { name: 'Mandatory', kinds: ['Mandatory missing', 'Mandatory courses', 'Not offered'] },
  { name: 'Prerequisites', kinds: ['Prerequisite'] },
  { name: 'Offerings', kinds: ['Unpublished', 'Offering', 'Not eligible', 'Already passed', 'Duplicate', 'Course'] },
  { name: 'Capacity', kinds: ['Capacity'] },
  { name: 'Credit hours', kinds: ['Credit hours'] }
];

export function checkLights(result) {
  if (!result) return [];
  const known = new Set(CHECKS.flatMap((check) => check.kinds));
  const blocking = result.issues.filter((issue) => issue.blocking);
  const lights = CHECKS.map((check) => {
    const items = blocking.filter((issue) => check.kinds.includes(issue.kind));
    return { name: check.name, tone: items.length > 0 ? 'red' : 'ok', items };
  });
  const other = blocking.filter((issue) => !known.has(issue.kind));
  if (other.length > 0) lights.push({ name: 'Other', tone: 'red', items: other });
  const notes = result.issues.filter((issue) => !issue.blocking);
  lights.push({ name: 'Notes', tone: notes.length > 0 ? 'amb' : 'ok', items: notes });
  return lights;
}

const lineOf = (issue) => (issue.course && issue.course !== 'Whole schedule' ? `${issue.course}: ${issue.message}` : issue.message);

export default function BuilderValidation({ studentId, termId, refreshKey, onLoaded }) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '', checkedAt: null });
  const [retryKey, setRetryKey] = useState(0);
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.data ? 'refreshing' : 'loading', error: '' }));
    onLoaded?.(null);
    draftSchedulesApi
      .validation(studentId, termId || undefined, { signal: controller.signal })
      .then((data) => {
        const next = normalizeValidation(data);
        setView({ status: 'ready', data: next, error: '', checkedAt: new Date().toISOString() });
        onLoaded?.(next);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: cleanMessage(err.message), checkedAt: null });
      });
    return () => controller.abort();
  }, [studentId, termId, refreshKey, retryKey]);

  const result = view.data;
  const refreshing = view.status === 'refreshing';
  const lights = checkLights(result);
  const failing = lights.filter((light) => light.tone === 'red').length;
  const current = lights.find((light) => light.name === picked) || lights.find((light) => light.tone === 'red') || lights.find((light) => light.tone === 'amb') || lights[0];
  const title = !result ? 'Problems' : result.blocking > 0 ? `${plural(result.blocking, 'problem blocks', 'problems block')} "Mark ready"` : 'Nothing blocks "Mark ready"';
  const summary =
    view.status === 'loading'
      ? 'Checking the draft'
      : view.status === 'error'
        ? 'The check did not run'
        : `${failing} of ${lights.length} checks failing${result.notes > 0 ? ` · ${plural(result.notes, 'note', 'notes')}` : ''}`;

  return (
    <BuilderBlock
      id="builder.problems"
      title={title}
      summary={summary}
      className="sb-probs"
      right={
        <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)} disabled={refreshing || view.status === 'loading'}>
          <i className="ic ic-clock" aria-hidden="true" />
          {refreshing ? 'Checking…' : 'Check again'}
        </button>
      }
    >
      {view.status === 'loading' && (
        <p className="px sb-wait" role="status">
          Checking the draft
          <span className="cur" />
        </p>
      )}
      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g8">
            <b className="px">Could not check the draft</b>
            <span>{view.error}</span>
            <span>The schedule can't be marked ready until the check works.</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
      {result && view.status !== 'error' && (
        <div className="sb-pf" aria-busy={refreshing}>
          <div className="sb-pf-top">
            <span>{`${failing} of ${lights.length} checks failing`}</span>
            <span className="mut">Pick a light to read it</span>
          </div>
          <div className="sb-pf-grid" role="group" aria-label="Checks">
            {lights.map((light) => (
              <button
                key={light.name}
                type="button"
                className={`sb-pf-l ${light.tone}`}
                aria-pressed={current?.name === light.name}
                title={`${light.name}: ${light.tone === 'red' ? 'blocks Mark ready' : light.tone === 'amb' ? 'note, does not block' : 'passed'}`}
                onClick={() => setPicked(light.name)}
              >
                <span className="led" aria-hidden="true" />
                <span>{light.name}</span>
              </button>
            ))}
          </div>
          {current && (
            <div className="sb-pf-msg" aria-live="polite">
              <b>{`${current.name} · ${current.tone === 'red' ? 'blocks Mark ready' : current.tone === 'amb' ? 'note' : 'passed'}`}</b>
              {current.items.length > 0 ? current.items.map((issue) => <span key={issue.key}>{lineOf(issue)}</span>) : <span>Nothing to fix here.</span>}
            </div>
          )}
          <p className="help sb-m0">
            {view.checkedAt ? `Checked ${formatDateTime(view.checkedAt)}. ` : ''}Worked out from the draft as it is now; nothing is stored.
          </p>
        </div>
      )}
    </BuilderBlock>
  );
}
