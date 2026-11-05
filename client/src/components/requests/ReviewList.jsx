import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import Field from '../ui/Field.jsx';
import { formatTime } from '../../utils/formatDate.js';
import './ReviewList.css';

/*
 * A searchable list of requests (THEME.md 7.9, 7.10), used by the Coordinator's Requests inbox (req 65, 66).
 * The search lives in the URL (?search=), so a reload or Back shows the same results.
 * Searching happens on the server; this component only sends the query.
 *
 * Props:
 *   idPrefix          unique per list, used for field ids
 *   label, title      table label and window title
 *   noun              ['request', 'requests'] for the result count
 *   load(params, { signal }) -> { [rowsKey]: [...], total, filtered }
 *   rowsKey           'requests'
 *   searchLabel, searchPlaceholder
 *   columns
 *   emptyAll          { title, text } when nothing exists at all
 *   onRefresh()       optional, called when the Coordinator presses Refresh (the list itself reloads too)
 */

const SEARCH_DELAY = 300;

export default function ReviewList({
  idPrefix,
  label,
  title,
  noun,
  load,
  rowsKey,
  searchLabel = 'Search',
  searchPlaceholder,
  columns,
  emptyAll,
  onRefresh
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') || '';
  const [view, setView] = useState({ status: 'loading', rows: [], total: 0, error: '', loadedAt: null });
  const [retryKey, setRetryKey] = useState(0);
  const [searchText, setSearchText] = useState(search);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    load(search ? { search } : {}, { signal: controller.signal })
      .then((data) =>
        setView({ status: 'ready', rows: data?.[rowsKey] || [], total: data?.total ?? 0, error: '', loadedAt: new Date() })
      )
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], total: 0, error: err.message, loadedAt: null });
      });
    return () => controller.abort();
  }, [search, load, rowsKey, retryKey]);

  const setSearch = useCallback(
    (value) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set('search', value);
          else next.delete('search');
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Search a moment after the last key press, not on every letter.
  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setSearch(typed), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setSearch]);

  // Keep the box in step when the URL changes from outside (Back, Clear search).
  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  // Load the list again, for requests sent since the page opened.
  const refresh = () => {
    setRetryKey((key) => key + 1);
    onRefresh?.();
  };

  const clearSearch = () => {
    setSearchText('');
    setSearch('');
  };

  // Enter searches straight away instead of waiting for the typing pause.
  const searchNow = (event) => {
    event.preventDefault();
    setSearch(searchText.trim());
  };

  // Escape empties the box and shows every request again at once.
  const onSearchKey = (event) => {
    if (event.key !== 'Escape' || (!searchText && !search)) return;
    event.preventDefault();
    clearSearch();
  };

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const nothingAtAll = ready && view.total === 0;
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
      {view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
      <button type="button" className="btn sm" onClick={refresh} disabled={view.status === 'loading' || view.status === 'refreshing'}>
        <i className="ic ic-clock" aria-hidden="true" />
        Refresh
      </button>
    </>
  );

  return (
    <div className="col review-list">
      <Window title="Search" icon="search">
        <form className="row wrap" role="search" aria-label={`Search ${label.toLowerCase()}`} onSubmit={searchNow}>
          <Field
            id={`${idPrefix}-search`}
            label={searchLabel}
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            onKeyDown={onSearchKey}
            placeholder={searchPlaceholder}
            help="Results update as you type. Enter searches now, Esc clears."
            autoComplete="off"
            className="review-search"
          />
          <button
            type="button"
            className="btn"
            style={{ alignSelf: 'flex-end' }}
            onClick={clearSearch}
            disabled={!search && !searchText}
          >
            <i className="ic ic-x" aria-hidden="true" />
            Clear search
          </button>
        </form>
      </Window>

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
              {search && (
                <button type="button" className="btn" onClick={clearSearch}>
                  <i className="ic ic-x" aria-hidden="true" />
                  Clear search
                </button>
              )}
            </div>
          </div>
        )}

        {ready && (
          <>
            {search && (
              <div className="row wrap review-active" aria-label="Active search">
                <span className="lbl">Active:</span>
                <span className="chip blue plain">Search: {search}</span>
              </div>
            )}
            <DataTable
              label={label}
              className="review-table"
              columns={columns}
              rows={view.rows}
              getRowKey={(row) => row.id}
              loading={view.status === 'refreshing'}
              emptyTitle={nothingAtAll ? emptyAll.title : 'No matches'}
              emptyMessage={
                nothingAtAll ? (
                  emptyAll.text
                ) : (
                  <>
                    Nothing matches this search. Check the spelling or try a shorter part of the ID, code, name or email.
                    <span className="review-empty-action">
                      <button type="button" className="btn sm" onClick={clearSearch}>
                        <i className="ic ic-x" aria-hidden="true" />
                        Clear search
                      </button>
                    </span>
                  </>
                )
              }
            />
          </>
        )}
      </Window>
    </div>
  );
}
