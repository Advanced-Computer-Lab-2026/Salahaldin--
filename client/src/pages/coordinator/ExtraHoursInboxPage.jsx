import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { dateCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import {
  DECISIONS,
  FILTER_KEYS,
  NONE,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
  advisorsOf,
  filterExtraHours,
  normalizeExtraHoursList
} from '../../utils/extraHours.js';
import { formatTime } from '../../utils/formatDate.js';
import './ExtraHoursInboxPage.css';

const SEARCH_DELAY = 300;

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (r) => studentCell(r.student) },
  {
    key: 'courses',
    header: 'Courses',
    width: 'minmax(0, 0.9fr)',
    render: (r) =>
      r.courses.length > 0 ? (
        <span className="row ehi-tags">
          {r.courses.map((course) => (
            <span key={course.key} className="tag">
              {course.code}
            </span>
          ))}
        </span>
      ) : (
        <span className="mut">No courses</span>
      )
  },
  { key: 'hours', header: 'Hours', width: '64px', render: (r) => r.hours },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 0.8fr)', render: (r) => r.advisor?.fullName || <span className="mut">Unknown advisor</span> },
  { key: 'submitted', header: 'Submitted', width: '120px', render: (r) => dateCell(r.submittedAt) },
  { key: 'decision', header: 'Decision', width: '130px', render: (r) => statusCell(r.decision) },
  {
    key: 'settlement',
    header: 'Settlement',
    width: '330px',
    render: (r) =>
      r.status ? (
        <span className="ehi-set">
          {statusCell(r.status)}
          <span className="sub">{r.option || 'Not chosen yet'}</span>
        </span>
      ) : (
        <span className="mut">—</span>
      )
  }
];

export default function ExtraHoursInboxPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);
  const [view, setView] = useState({ status: 'loading', rows: [], error: '', loadedAt: null });
  const [retryKey, setRetryKey] = useState(0);
  const [searchText, setSearchText] = useState(filters.search);
  const counts = useInboxCounts(retryKey);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    extraHoursRequestsApi
      .list({ signal: controller.signal })
      .then((data) => setView({ status: 'ready', rows: normalizeExtraHoursList(data), error: '', loadedAt: new Date() }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], error: err.message, loadedAt: null });
      });
    return () => controller.abort();
  }, [retryKey]);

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
    if (typed === filters.search) return undefined;
    const timer = setTimeout(() => setParams({ search: typed }), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, filters.search, setParams]);

  useEffect(() => {
    setSearchText((typed) => (typed.trim() === filters.search ? typed : filters.search));
  }, [filters.search]);

  const clearFilters = () => {
    setSearchText('');
    setParams(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));
  };

  const advisors = useMemo(() => advisorsOf(view.rows), [view.rows]);
  const rows = useMemo(() => filterExtraHours(view.rows, filters), [view.rows, filters]);
  const ready = view.status === 'ready' || view.status === 'refreshing';
  const footer = (
    <>
      <span className="sp" />
      {view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
      <button
        type="button"
        className="btn sm"
        onClick={() => setRetryKey((key) => key + 1)}
        disabled={view.status === 'loading' || view.status === 'refreshing'}
      >
        <i className="ic ic-clock" aria-hidden="true" />
        Refresh
      </button>
    </>
  );

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXTRA_HOURS']}
      showBack={false}
      help="Search by student ID. Filter by the advisor who asked, the decision, and how and whether it was paid. Open a row to see the whole request."
    >
      <PageHead
        title="Requests inbox"
        subtitle="Requests from advisors that need a coordinator's decision."
        tabs={<InboxTabs current="extraHours" counts={counts} />}
      />

      <div className="col ehi-page">
        <Window label="Extra-hours requests" bodyClassName={null} footer={footer}>
          <FilterBar
            id="inbox-extra-hours"
            search={{ label: 'Search by student ID', placeholder: 'Search by student ID (64-12345)', value: searchText, onChange: setSearchText }}
            filters={[
              {
                key: 'advisor',
                label: 'Requested by',
                inline: true,
                value: filters.advisor,
                options: [
                  ...(filters.advisor && !advisors.some((advisor) => advisor.id === filters.advisor)
                    ? [{ value: filters.advisor, label: 'Selected advisor' }]
                    : []),
                  ...advisors.map((advisor) => ({ value: advisor.id, label: advisor.fullName }))
                ],
                onChange: (value) => setParams({ advisor: value })
              },
              {
                key: 'decision',
                label: 'Decision',
                inline: true,
                value: filters.decision,
                options: DECISIONS.map((d) => ({ value: d, label: d })),
                onChange: (value) => setParams({ decision: value })
              },
              {
                key: 'option',
                label: 'Settlement option',
                value: filters.option,
                options: [...SETTLEMENT_OPTIONS.map((o) => ({ value: o, label: o })), { value: NONE, label: 'Not chosen yet' }],
                onChange: (value) => setParams({ option: value })
              },
              {
                key: 'status',
                label: 'Settlement status',
                value: filters.status,
                options: [...SETTLEMENT_STATUSES.map((o) => ({ value: o, label: o })), { value: NONE, label: 'None yet' }],
                onChange: (value) => setParams({ status: value })
              }
            ]}
            onClearAll={clearFilters}
          />
          {ready && (
            <ResultCaption
              shown={rows.length}
              total={view.rows.length}
              noun={view.rows.length === 1 ? 'request' : 'requests'}
              extra={rows.length > 0 ? 'Newest first' : null}
            />
          )}
          {view.status === 'loading' && (
            <div className="win-b col ehi-state" role="status">
              <p className="px u-m-0 u-fs-13">
                Loading
                <span className="cur u-ml-8" />
              </p>
            </div>
          )}

          {view.status === 'error' && (
            <div className="win-b col ehi-state">
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col u-gap-6">
                  <b className="px">Could not load the list</b>
                  <span>{view.error}</span>
                </div>
              </div>
              <button type="button" className="btn pri" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          )}

          {ready && (
            <>
              <DataTable
                label="Extra-hours requests"
                className="ehi-table"
                columns={COLUMNS}
                rows={rows}
                getRowKey={(row) => row.id}
                onRowClick={(row) => navigate(`/coordinator/inbox/extra-hours/${row.id}`)}
                getRowLabel={(row) => `Open the extra-hours request of ${row.student?.fullName || 'a student'}`}
                loading={view.status === 'refreshing'}
                emptyTitle={view.rows.length === 0 ? 'No extra-hours requests' : 'No matches'}
                emptyMessage={
                  view.rows.length === 0 ? (
                    'No advisor has asked for extra hours yet.'
                  ) : (
                    <>
                      Nothing matches this student ID and these filters. Try clearing a filter or checking the ID.
                      <span className="ehi-empty-action">
                        <button type="button" className="btn sm" onClick={clearFilters}>
                          <i className="ic ic-x" aria-hidden="true" />
                          Clear filters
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
    </Shell>
  );
}
