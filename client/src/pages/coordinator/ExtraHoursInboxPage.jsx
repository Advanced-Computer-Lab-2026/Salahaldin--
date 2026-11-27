import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { dayCell, statusCell, studentCell, twoLineCell } from '../../components/requests/requestCells.jsx';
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
import '../../components/requests/ReviewList.css';
import './ExtraHoursInboxPage.css';

const SEARCH_DELAY = 300;

function decisionCell(r) {
  if (r.decision === 'Pending' || r.decision === 'Rejected' || r.decision === 'Withdrawn') return statusCell(r.decision);
  return statusCell(r.status || 'Awaiting Payment Choice');
}

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', sortKey: 'student', render: (r) => studentCell(r.student) },
  {
    key: 'courses',
    header: 'Courses · hours',
    width: 'minmax(0, 1fr)',
    sortKey: 'courses',
    render: (r) =>
      twoLineCell(
        r.courses.length > 0 ? r.courses.map((course) => course.code).join(', ') : 'No courses',
        [`${r.hours} ${r.hours === 1 ? 'hour' : 'hours'}`, Number.isFinite(r.total) ? `${r.total.toLocaleString('en-US')} EGP` : null]
          .filter(Boolean)
          .join(' · ')
      )
  },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 0.9fr)', sortKey: 'advisor', render: (r) => r.advisor?.fullName || <span className="mut">Unknown advisor</span> },
  { key: 'submitted', header: 'Submitted', width: '110px', sortKey: 'submitted', render: (r) => dayCell(r.submittedAt) },
  { key: 'decision', header: 'Status', width: 'minmax(0, 1fr)', sortKey: 'decision', render: decisionCell }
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
  // The decision is a view (with counts); the rest are filters. Waiting ones first until a column is sorted.
  const { sort, onSort, sortRows } = useSort('', 'asc', ['submitted']);
  const undecided = useMemo(() => filterExtraHours(view.rows, { ...filters, decision: '' }), [view.rows, filters]);
  const rows = useMemo(() => {
    const time = (row) => new Date(row.submittedAt || 0).getTime();
    const base = undecided.filter((r) => !filters.decision || r.decision === filters.decision);
    if (!sort.sortBy) return [...base].sort((a, b) => (b.decision === 'Pending') - (a.decision === 'Pending') || time(b) - time(a));
    return sortRows(base, {
      student: (r) => (r.student?.fullName || '~').toLowerCase(),
      courses: (r) => r.hours ?? 0,
      advisor: (r) => (r.advisor?.fullName || '~').toLowerCase(),
      submitted: time,
      decision: (r) => (r.decision === 'Approved' ? r.status || 'Awaiting Payment Choice' : r.decision)
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undecided, filters.decision, sort]);
  const { pageRows, pager } = usePagedRows(rows, { id: 'inboxExtraHours', resetKey: searchParams.toString() + JSON.stringify(sort) });
  const ready = view.status === 'ready' || view.status === 'refreshing';
  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXTRA_HOURS']}
      showBack={false}
      help="Search by student ID. Filter by the advisor who asked, the decision, and how and whether it was paid. Open a row to see the whole request."
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors and students that need you" tabs={<InboxTabs current="extraHours" counts={counts} />} />

      <div className="col ehi-page">
        <Window label="Extra hours" bodyClassName={null} className="s3" footer={ready && rows.length > 0 ? <ListPager pager={pager} /> : null}>
          <DefsToolbar
            search={{ label: 'Search by student ID', placeholder: 'Student ID', value: searchText, onChange: setSearchText }}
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
            views={{
              label: 'Coordinator decision',
              value: filters.decision,
              options: [{ value: '', label: 'All', count: undecided.length }, ...DECISIONS.map((d) => ({ value: d, label: d, count: undecided.filter((r) => r.decision === d).length }))],
              onChange: (value) => setParams({ decision: value })
            }}
            onClearAll={clearFilters}
          />
          {ready && <ResultCaption shown={rows.length} total={view.rows.length} noun={view.rows.length === 1 ? 'request' : 'requests'} always />}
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
              <SortTable
                label="Extra-hours requests"
                className="ehi-table"
                columns={COLUMNS}
                rows={pageRows}
                sort={sort}
                onSort={onSort}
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
