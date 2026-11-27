import { useEffect, useState } from 'react';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeHours } from '../../utils/draftSchedule.js';

// One cell per `per` credit hours (a cell takes the kind of its first hour).
function cells(hours, mandatoryHours, per = 1) {
  const cap = Math.max(hours.maximum || 0, hours.allowed + hours.extra, hours.selected, 1);
  const mandatory = Math.min(mandatoryHours, hours.selected);
  const other = Math.max(0, hours.selected - mandatory);
  const limit = hours.allowed + hours.extra;
  return Array.from({ length: Math.ceil(cap / per) }, (_, n) => {
    const i = n * per;
    const kind = i < mandatory ? 'm' : i < mandatory + other ? 'o' : i < limit ? 'f' : 'x';
    return n === Math.ceil(limit / per) - 1 ? `${kind} lim` : kind;
  });
}

// `head`: the schedule builder's page-head layout: the max sits right after the bar, remaining on the right.
export default function BuilderHours({ studentId, termId, refreshKey, mandatoryHours = 0, onLoaded, head = false, per = 1 }) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.data ? 'refreshing' : 'loading', error: '' }));
    draftSchedulesApi
      .creditHours(studentId, termId || undefined, { signal: controller.signal })
      .then((data) => {
        const next = normalizeHours(data);
        setView({ status: 'ready', data: next, error: '' });
        onLoaded?.(next);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, termId, refreshKey, retryKey]);

  const hours = view.data;

  // In the page head it is one more fact like Student ID: a label, then "20 [bar] 26 · 6 left".
  if (head) {
    return (
      <span className="sbx-hfact" role="group" aria-label="Credit hours" aria-busy={view.status === 'refreshing'}>
        <span className="k">Credit hours</span>
        <span className="v sbx-hv">
          {view.status === 'loading' && <span className="mut">Loading…</span>}
          {view.status === 'error' && (
            <>
              <span className="sbx-err">Could not load them.</span>
              <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)}>
                Try again
              </button>
            </>
          )}
          {hours && view.status !== 'error' && (
            <>
              <span title="Selected">{hours.selected}</span>
              <span
                className="sbx-disk sbx-hd"
                role="img"
                aria-label={`${hours.selected} of ${hours.allowed + hours.extra} credit hours used`}
                title="Blue: mandatory · green: other courses · white: free up to the allowance · striped: extra hours only · red line: allowance"
              >
                <span className="sbx-dk">
                  {cells(hours, mandatoryHours, per).map((kind, i) => (
                    <i key={i} className={kind} />
                  ))}
                </span>
              </span>
              <span title={`At most ${hours.allowed + hours.extra} credit hours${hours.extra ? `, ${hours.extra} of them extra` : ''}`}>
                {hours.allowed + hours.extra}
              </span>
              <span className={hours.remaining > 0 ? 'sbx-ok' : 'sbx-no'}>
                · {hours.remaining >= 0 ? `${hours.remaining} left` : `${-hours.remaining} over`}
              </span>
            </>
          )}
        </span>
      </span>
    );
  }

  return (
    <div className="sbx-hours" role="group" aria-label="Credit hours" aria-busy={view.status === 'refreshing'}>
      <span className="sbx-hl">Credit hours</span>
      {view.status === 'loading' && (
        <span className="px sb-wait" role="status">
          Loading
          <span className="cur" />
        </span>
      )}
      {view.status === 'error' && (
        <>
          <span className="sbx-err">Could not load the credit hours. {view.error}</span>
          <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </>
      )}
      {hours && view.status !== 'error' && (
        <>
          <span
            className="sbx-disk"
            role="img"
            aria-label={`${hours.selected} of ${hours.allowed + hours.extra} credit hours used`}
            title="Blue: mandatory · green: other courses · white: free up to the allowance · striped: extra hours only · red line: allowance"
          >
            <span className="sbx-dk">
              {cells(hours, mandatoryHours).map((kind, i) => (
                <i key={i} className={kind} />
              ))}
            </span>
          </span>
          <span className="sbx-v">
            <b>{hours.selected}</b>selected
          </span>
          <span className="sbx-v">
            <b>{hours.allowed}</b>allowed
          </span>
          <span className="sbx-v">
            <b>{hours.extra}</b>extra approved
          </span>
          <span className={`sbx-v ${hours.remaining > 0 ? 'ok' : 'no'}`}>
            <b>{hours.remaining}</b>remaining
          </span>
        </>
      )}
    </div>
  );
}
