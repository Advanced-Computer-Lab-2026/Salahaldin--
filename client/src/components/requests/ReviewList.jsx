import { useEffect, useState } from 'react';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import './ReviewList.css';

/*
 * A list of requests (THEME.md 7.9), used by the Coordinator's Requests inbox (req 65).
 *
 * Props:
 *   label, title      table label and window title
 *   noun              ['request', 'requests'] for the result count
 *   load(params, { signal }) -> { [rowsKey]: [...], total, filtered }
 *   rowsKey           'requests'
 *   columns
 *   emptyAll          { title, text } when nothing exists at all
 */

export default function ReviewList({ label, title, noun, load, rowsKey, columns, emptyAll }) {
  const [view, setView] = useState({ status: 'loading', rows: [], total: 0, error: '' });
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    load({}, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', rows: data?.[rowsKey] || [], total: data?.total ?? 0, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], total: 0, error: err.message });
      });
    return () => controller.abort();
  }, [load, rowsKey, retryKey]);

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const plural = (count) => `${count} ${count === 1 ? noun[0] : noun[1]}`;
  const footer = (
    <>
      <span aria-live="polite">
        {view.status === 'loading' || view.status === 'refreshing'
          ? 'Loading…'
          : ready
            ? `Showing ${view.rows.length} of ${plural(view.total)}`
            : `Showing 0 ${noun[1]}`}
      </span>
      <span className="sp" />
      {ready && view.rows.length > 0 && <span className="mut">Newest first</span>}
    </>
  );

  return (
    <div className="col review-list">
      <Window title={title} icon="list" bodyClassName={null} footer={footer}>
        {view.status === 'loading' && (
          <div className="win-b col review-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        )}

        {view.status === 'error' && (
          <div className="win-b col review-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load the list</b>
                <span>{view.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}

        {ready && (
          <DataTable
            label={label}
            className="review-table"
            columns={columns}
            rows={view.rows}
            getRowKey={(row) => row.id}
            loading={view.status === 'refreshing'}
            emptyTitle={emptyAll.title}
            emptyMessage={emptyAll.text}
          />
        )}
      </Window>
    </div>
  );
}
