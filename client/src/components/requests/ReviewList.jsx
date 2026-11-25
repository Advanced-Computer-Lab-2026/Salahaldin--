import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../ui/FilterBar.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';
import { formatTime } from '../../utils/formatDate.js';
import './ReviewList.css';

const KEYS = ['search', 'status', 'advisor', 'submittedFrom', 'submittedTo'];
const SEARCH_DELAY = 300;
export default function ReviewList({
  idPrefix,
  label,
  title,
  noun,
  load,
  rowsKey,
  statuses,
  showAdvisorFilter = false,
  searchLabel = 'Search',
  searchPlaceholder,
  dateLabel = 'Submitted',
  columns,
  onOpen,
  getRowLabel,
  emptyAll,
  onRefresh
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);
  const search = filters.search;
  const hasFilters = KEYS.some((key) => filters[key]);
  const dateError =
    filters.submittedFrom && filters.submittedTo && filters.submittedFrom > filters.submittedTo
      ? 'The "from" date must be on or before the "to" date.'
      : '';

  const [view, setView] = useState({ status: 'loading', rows: [], total: 0, error: '', loadedAt: null });
  const [retryKey, setRetryKey] = useState(0);
  const [searchText, setSearchText] = useState(search);
  const [advisors, setAdvisors] = useState({ status: showAdvisorFilter ? 'loading' : 'idle', list: [] });

  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    const params = {};
    KEYS.forEach((key) => {
      if (filters[key] && (key !== 'advisor' || showAdvisorFilter)) params[key] = filters[key];
    });
    load(params, { signal: controller.signal })
      .then((data) =>
        setView({ status: 'ready', rows: data?.[rowsKey] || [], total: data?.total ?? 0, error: '', loadedAt: new Date() })
      )
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], total: 0, error: err.message, loadedAt: null });
      });
    return () => controller.abort();
  }, [filters, load, rowsKey, showAdvisorFilter, dateError, retryKey]);

  useEffect(() => {
    if (!showAdvisorFilter) return undefined;
    const controller = new AbortController();
    advisorsApi
      .list({ signal: controller.signal })
      .then((list) => setAdvisors({ status: 'ready', list: Array.isArray(list) ? list : [] }))
      .catch((err) => {
        if (err.name !== 'AbortError') setAdvisors({ status: 'error', list: [] });
      });
    return () => controller.abort();
  }, [showAdvisorFilter]);

  const setParams = useCallback(
    (changes) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          Object.entries(changes).forEach(([key, value]) => {
            if (value) next.set(key, value);
            else next.delete(key);
          });
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setParams({ search: typed }), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setParams]);

  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  const refresh = () => {
    setRetryKey((key) => key + 1);
    onRefresh?.();
  };

  const clearFilters = () => {
    setSearchText('');
    setParams(Object.fromEntries(KEYS.map((key) => [key, ''])));
  };

  const advisorOptions = [
    ...(filters.advisor && !advisors.list.some((advisor) => advisor.id === filters.advisor) ? [{ value: filters.advisor, label: 'Selected advisor' }] : []),
    ...advisors.list.map((advisor) => ({ value: advisor.id, label: advisor.inAdvisingSystem === false ? `${advisor.fullName} (not in advising)` : advisor.fullName }))
  ];
  const filterDefs = [
    { key: 'status', label: 'Status', inline: true, value: filters.status, options: statuses.map((x) => ({ value: x, label: x })), onChange: (value) => setParams({ status: value }) },
    ...(showAdvisorFilter ? [{ key: 'advisor', label: 'Advisor', inline: true, value: filters.advisor, options: advisorOptions, onChange: (value) => setParams({ advisor: value }) }] : []),
    {
      key: 'submittedFrom',
      label: `${dateLabel} from`,
      type: 'date',
      value: filters.submittedFrom,
      max: filters.submittedTo || undefined,
      onChange: (value) => setParams({ submittedFrom: value })
    },
    {
      key: 'submittedTo',
      label: `${dateLabel} to`,
      type: 'date',
      value: filters.submittedTo,
      min: filters.submittedFrom || undefined,
      onChange: (value) => setParams({ submittedTo: value })
    }
  ];

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const nothingAtAll = ready && view.total === 0;
  const footer = (
    <>
      <span className="sp" />
      {!dateError && view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
      <button
        type="button"
        className="btn sm"
        onClick={refresh}
        disabled={Boolean(dateError) || view.status === 'loading' || view.status === 'refreshing'}
      >
        <i className="ic ic-clock" aria-hidden="true" />
        Refresh
      </button>
    </>
  );

  return (
    <div className="col review-list">
      <Window label={title} bodyClassName={null} footer={footer}>
        <FilterBar
          id={`review-${idPrefix}`}
          search={{ label: searchLabel, placeholder: searchPlaceholder, value: searchText, onChange: setSearchText }}
          filters={filterDefs}
          onClearAll={clearFilters}
        />
        {showAdvisorFilter && advisors.status === 'error' && <p className="help review-note">The advisor list could not be loaded. Reload the page to try again.</p>}
        {ready && !dateError && (
          <ResultCaption shown={view.rows.length} total={view.total} noun={view.total === 1 ? noun[0] : noun[1]} extra={view.rows.length > 0 ? 'Newest first' : null} />
        )}
        {view.status === 'loading' && !dateError && (
          <div className="win-b col review-state" role="status">
            <p className="px u-m-0 u-fs-13">
              Loading
              <span className="cur u-ml-8" />
            </p>
          </div>
        )}

        {view.status === 'error' && !dateError && (
          <div className="win-b col review-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Could not load the list</b>
                <span>{view.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
              {hasFilters && (
                <button type="button" className="btn" onClick={clearFilters}>
                  Clear all
                </button>
              )}
            </div>
          </div>
        )}

        {dateError && (
          <div className="win-b">
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{dateError} Fix the dates to see results.</span>
            </div>
          </div>
        )}

        {ready && !dateError && (
          <>
            <DataTable
              label={label}
              className="review-table"
              columns={columns}
              rows={view.rows}
              getRowKey={(row) => row.id}
              onRowClick={onOpen}
              getRowLabel={getRowLabel}
              loading={view.status === 'refreshing'}
              emptyTitle={nothingAtAll ? emptyAll.title : 'No matches'}
              emptyMessage={
                nothingAtAll ? (
                  emptyAll.text
                ) : (
                  <>
                    Nothing matches this search and these filters.
                    <span className="review-empty-action">
                      <button type="button" className="btn sm" onClick={clearFilters}>
                        Clear all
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
