import { useEffect, useState } from 'react';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeValidation } from '../../utils/draftSchedule.js';
import { cleanMessage } from '../../utils/cleanMessage.js';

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

// The course code goes first, unless the server's message already starts with it ("DMET 703 is missing…").
const lineOf = (issue) =>
  issue.course && issue.course !== 'Whole schedule' && !String(issue.message || '').startsWith(issue.course)
    ? `${issue.course}: ${issue.message}`
    : issue.message;

export default function BuilderValidation({ studentId, termId, refreshKey, onLoaded }) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '', checkedAt: null });
  const [retryKey, setRetryKey] = useState(0);
  const [showPassed, setShowPassed] = useState(false);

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
  // Only checks that need reading are listed, already open; the ones that passed fold into one line.
  const shown = lights.filter((light) => light.tone !== 'ok');
  const passed = lights.filter((light) => light.tone === 'ok');
  return (
    <section className="sbx-check" aria-label="Checks before Mark ready">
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
        <div className="col sbx-ck" aria-busy={refreshing}>
          {shown.map((light) => (
            <div key={light.name} className={`sbx-ckl ${light.tone}`}>
              <span className="sbx-ckl-h">
                <span className="led" aria-hidden="true" />
                <b>{light.name}</b>
                <span className="mut">{light.tone === 'red' ? 'blocks Mark ready' : 'does not block'}</span>
              </span>
              {light.items.map((issue) => (
                <span key={issue.key} className="sbx-ckl-i">
                  {lineOf(issue)}
                </span>
              ))}
            </div>
          ))}
          {passed.length > 0 && (
            <div className="sbx-ckp">
              <span className="sbx-ckp-l">
                ✓ {shown.length ? `${plural(passed.length, 'more check', 'more checks')} passed` : `All ${passed.length} checks passed`}
                {showPassed && <span className="mut">: {passed.map((light) => light.name).join(', ')}</span>}
              </span>
              <button type="button" className="sbx-ckp-t" aria-expanded={showPassed} onClick={() => setShowPassed((v) => !v)}>
                {showPassed ? 'Hide' : 'Show'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
