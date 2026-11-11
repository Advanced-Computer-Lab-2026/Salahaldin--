import { useEffect, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeValidation } from '../../utils/draftSchedule.js';
import { formatDateTime } from '../../utils/formatDate.js';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const columns = [
  {
    key: 'kind',
    header: 'Kind',
    width: '170px',
    render: (issue) => <span className={`chip ${issue.tone}`.trim()}>{issue.kind}</span>
  },
  { key: 'course', header: 'Course', width: '200px', render: (issue) => issue.course },
  {
    key: 'message',
    header: 'What is wrong',
    width: 'minmax(0, 1fr)',
    render: (issue) => (
      <>
        {issue.message}
        {!issue.blocking && <span className="sub">Does not block Ready for Student Review.</span>}
      </>
    )
  }
];

export default function BuilderValidation({ studentId, termId, refreshKey, onLoaded }) {
  const [view, setView] = useState({ status: 'loading', data: null, error: '', checkedAt: null });
  const [retryKey, setRetryKey] = useState(0);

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
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message, checkedAt: null });
      });
    return () => controller.abort();
  }, [studentId, termId, refreshKey, retryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = view.data;
  const refreshing = view.status === 'refreshing';

  return (
    <Window
      title="3 · VALIDATION_ISSUES"
      icon="warn"
      footer={
        result && view.status !== 'error' ? (
          <>
            <span aria-live="polite">
              {plural(result.issues.length, 'issue', 'issues')} · {result.blocking} blocking · {plural(result.notes, 'note', 'notes')}
            </span>
            <span className="sp" />
            <span className="mut">Worked out from the draft as it is now; nothing is stored.</span>
          </>
        ) : undefined
      }
    >
      {view.status === 'loading' && (
        <p className="px" role="status" style={{ margin: 0, fontSize: 13 }}>
          Checking the draft
          <span className="cur" style={{ marginLeft: 8 }} />
        </p>
      )}
      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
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
        <div className="col sb-section" aria-busy={refreshing}>
          <div className="row sb-check">
            <span className={`chip ${result.blocking > 0 ? 'red' : 'green'}`}>
              {result.blocking > 0 ? plural(result.blocking, 'blocking issue', 'blocking issues') : 'Nothing blocks review'}
            </span>
            <span className="help sb-grow">
              {view.checkedAt ? `Checked ${formatDateTime(view.checkedAt)}: ` : ''}missing mandatory courses, missing lecture, tutorial or lab slots,
              prerequisites, unpublished offerings, clashes, capacity and credit hours.
            </span>
            <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)} disabled={refreshing}>
              <i className="ic ic-clock" aria-hidden="true" />
              {refreshing ? 'Checking…' : 'Check again'}
            </button>
          </div>
          <DataTable
            label="Validation issues in this draft"
            className="sb-issues"
            columns={columns}
            rows={result.issues}
            getRowKey={(issue) => issue.key}
            emptyTitle="No issues"
            emptyMessage="Every check passed."
          />
        </div>
      )}
    </Window>
  );
}
