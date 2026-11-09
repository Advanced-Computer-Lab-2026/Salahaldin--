import { useEffect, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeHours } from '../../utils/draftSchedule.js';

export default function BuilderHours({ studentId, termId, refreshKey, onLoaded }) {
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
  }, [studentId, termId, refreshKey, retryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const hours = view.data;
  const cap = hours ? hours.allowed + hours.extra : 0;
  const used = hours && cap > 0 ? Math.min(100, Math.round((hours.selected / cap) * 100)) : 0;

  return (
    <Window title="CREDIT_HOURS" icon="clock">
      {view.status === 'loading' && (
        <p className="px" role="status" style={{ margin: 0, fontSize: 13 }}>
          Loading the credit hours
          <span className="cur" style={{ marginLeft: 8 }} />
        </p>
      )}
      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the credit hours</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
      {hours && view.status !== 'error' && (
        <div className="col sb-hours" aria-busy={view.status === 'refreshing'}>
          <div className="sb-hours-row">
            <div className="sb-hours-cell">
              <span className="sb-hours-key">Selected</span>
              <b>{hours.selected}</b>
            </div>
            <div className="sb-hours-cell">
              <span className="sb-hours-key">Allowed</span>
              <b>{hours.allowed}</b>
            </div>
            <div className="sb-hours-cell">
              <span className="sb-hours-key">Extra (activated)</span>
              <b>{hours.extra}</b>
            </div>
            <div className={`sb-hours-cell ${hours.remaining <= 0 ? 'zero' : ''}`.trim()}>
              <span className="sb-hours-key">Remaining</span>
              <b>{hours.remaining}</b>
            </div>
          </div>
          <div className="sb-hours-bar" role="img" aria-label={`${hours.selected} of ${cap} credit hours used`}>
            <i style={{ width: `${used}%` }} />
          </div>
          <span className="help">
            {[hours.rule, `Maximum with extra hours: ${hours.maximum}.`, 'Mandatory courses are counted first.'].filter(Boolean).join(' ')}
          </span>
        </div>
      )}
    </Window>
  );
}
