import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import SortTable from '../s3/SortTable.jsx';
import DefsToolbar from '../s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../ui/ListPager.jsx';
import { ResultCaption } from '../ui/FilterBar.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';
import './ReviewList.css';

const KEYS = ['search', 'status', 'advisor', 'submitted', 'submittedFrom', 'submittedTo'];
const PRESETS = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' }
];
const daysAgo = (days) => {
  const d = new Date(Date.now() - days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const SEARCH_DELAY = 300;

// What each common column sorts by; a column can bring its own `sortValue(row)` instead.
const SORT_VALUES = {
  student: (r) => (r.student?.fullName || '~').toLowerCase(),
  course: (r) => r.course?.courseCode || '~',
  advisor: (r) => (r.advisor?.fullName || '~').toLowerCase(),
  submitted: (r) => new Date(r.submittedAt || 0).getTime(),
  status: (r) => r.status || '',
  plan: (r) => (r.terms?.length || 0) * 1000 + (r.totalHours || 0)
};
export default function ReviewList({
  idPrefix,
  label,
  title,
  noun,
  load,
  rowsKey,
  statuses,
  showAdvisorFilter = false,
  filterOrder = ['status', 'advisor', 'range'],
  pendingStatus,
  searchLabel = 'Search',
  searchPlaceholder,
  dateLabel = 'Submitted',
  columns,
  onOpen,
  getRowLabel,
  emptyAll,
  noMatch
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);
  const search = filters.search;
  const hasFilters = KEYS.some((key) => filters[key]);
  const dateError =
    filters.submittedFrom && filters.submittedTo && filters.submittedFrom > filters.submittedTo ? 'The "from" date must be on or before the "to" date.' : '';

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
      if (filters[key] && key !== 'submitted' && (key !== 'advisor' || showAdvisorFilter)) params[key] = filters[key];
    });
    if (filters.submitted) params.submittedFrom = daysAgo(Number(filters.submitted));
    load(params, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', rows: data?.[rowsKey] || [], total: data?.total ?? 0, error: '', loadedAt: new Date() }))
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

  const clearFilters = () => {
    setSearchText('');
    setParams(Object.fromEntries(KEYS.map((key) => [key, ''])));
  };

  const advisorOptions = [
    ...(filters.advisor && !advisors.list.some((advisor) => advisor.id === filters.advisor) ? [{ value: filters.advisor, label: 'Selected advisor' }] : []),
    ...advisors.list.map((advisor) => ({
      value: advisor.id,
      label: advisor.inAdvisingSystem === false ? `${advisor.fullName} (not in advising)` : advisor.fullName
    }))
  ];
  const defs = {
    status: {
      key: 'status',
      label: 'Status',
      inline: true,
      value: filters.status,
      options: statuses.map((x) => ({ value: x, label: x })),
      onChange: (value) => setParams({ status: value })
    },
    advisor: {
      key: 'advisor',
      label: 'Advisor',
      inline: true,
      value: filters.advisor,
      options: advisorOptions,
      onChange: (value) => setParams({ advisor: value })
    },
    submitted: {
      key: 'submitted',
      label: dateLabel,
      inline: true,
      value: filters.submitted,
      options: PRESETS,
      onChange: (value) => setParams({ submitted: value })
    },
    range: [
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
    ]
  };
  const filterDefs = filterOrder.filter((key) => key !== 'advisor' || showAdvisorFilter).flatMap((key) => defs[key]);
  // Until a column is picked: waiting ones first, newest first. Then that column, either way.
  const [sort, setSort] = useState({ sortBy: '', sortDir: 'asc' });
  const changeSort = (key) =>
    setSort((cur) => (cur.sortBy === key ? { sortBy: key, sortDir: cur.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: key === 'submitted' ? 'desc' : 'asc' }));
  const sortable = columns.map((c) => (c.sortValue || SORT_VALUES[c.key] ? { ...c, sortKey: c.key } : c));
  const rows = useMemo(() => {
    const time = (row) => new Date(row.submittedAt || 0).getTime();
    if (!sort.sortBy) {
      if (!pendingStatus) return view.rows;
      return [...view.rows].sort((a, b) => (b.status === pendingStatus) - (a.status === pendingStatus) || time(b) - time(a));
    }
    const col = columns.find((c) => c.key === sort.sortBy);
    const pick = col?.sortValue || SORT_VALUES[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return [...view.rows].sort((a, b) => (pick(a) > pick(b) ? factor : pick(a) < pick(b) ? -factor : 0));
  }, [view.rows, pendingStatus, sort, columns]);
  const { pageRows, pager } = usePagedRows(rows, { id: `review-${idPrefix}`, resetKey: searchParams.toString() + JSON.stringify(sort) });

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const nothingAtAll = ready && view.total === 0;
  return (
    <div className="col review-list">
      <Window label={title} bodyClassName={null} className="s3" footer={ready && !dateError && rows.length > 0 ? <ListPager pager={pager} /> : null}>
        <DefsToolbar
          search={{ label: searchLabel, placeholder: searchPlaceholder, value: searchText, onChange: setSearchText }}
          filters={filterDefs}
          onClearAll={clearFilters}
        />
        {showAdvisorFilter && advisors.status === 'error' && (
          <p className="help review-note">The advisor list could not be loaded. Reload the page to try again.</p>
        )}
        {ready && !dateError && (
          <ResultCaption
            shown={rows.length}
            total={view.total}
            noun={view.total === 1 ? noun[0] : noun[1]}
            always
          />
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
            <SortTable
              label={label}
              className="review-table"
              columns={sortable}
              rows={pageRows}
              sort={sort}
              onSort={changeSort}
              getRowKey={(row) => row.id}
              onRowClick={onOpen}
              getRowLabel={getRowLabel}
              loading={view.status === 'refreshing'}
              emptyTitle={nothingAtAll ? emptyAll.title : noMatch || 'No matches'}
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
