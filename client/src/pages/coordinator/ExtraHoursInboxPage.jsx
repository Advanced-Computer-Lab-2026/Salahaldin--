import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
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
const plural = (count) => `${count} ${count === 1 ? 'request' : 'requests'}`;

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
  const [showFilters, setShowFilters] = useState(true);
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

  const searchNow = (event) => {
    event.preventDefault();
    setParams({ search: searchText.trim() });
  };

  const onSearchKey = (event) => {
    if (event.key !== 'Escape' || (!searchText && !filters.search)) return;
    event.preventDefault();
    setSearchText('');
    setParams({ search: '' });
  };

  const advisors = useMemo(() => advisorsOf(view.rows), [view.rows]);
  const rows = useMemo(() => filterExtraHours(view.rows, filters), [view.rows, filters]);
  const ready = view.status === 'ready' || view.status === 'refreshing';
  const hasAny = FILTER_KEYS.some((key) => filters[key]);
  const hiddenCount = ['advisor', 'decision', 'option', 'status'].filter((key) => filters[key]).length;

  const advisorName = (id) => advisors.find((advisor) => advisor.id === id)?.fullName || 'Selected advisor';
  const optionName = (value) => (value === NONE ? 'Not chosen yet' : value);
  const statusName = (value) => (value === NONE ? 'None yet' : value);
  const chips = [];
  if (filters.search) chips.push(`Student ID: ${filters.search}`);
  if (filters.advisor) chips.push(`Requested by: ${advisorName(filters.advisor)}`);
  if (filters.decision) chips.push(`Decision: ${filters.decision}`);
  if (filters.option) chips.push(`Settlement option: ${optionName(filters.option)}`);
  if (filters.status) chips.push(`Settlement status: ${statusName(filters.status)}`);

  const footer = (
    <>
      <span aria-live="polite">
        {view.status === 'loading' || view.status === 'refreshing'
          ? 'Loading…'
          : ready
            ? `Showing ${rows.length} of ${plural(view.rows.length)}`
            : 'Showing 0 requests'}
      </span>
      <span className="sp" />
      {ready && rows.length > 0 && <span className="mut">Newest first</span>}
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
      navCounts={{ '/coordinator/inbox': counts.removals + counts.extraHours + counts.slotChanges + counts.exitExams + counts.plans }}
      tip="Search by student ID. Filter by the advisor who asked, the decision, and how and whether it was paid. Open a row to see the whole request."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${counts.extraHours} pending` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors that need a coordinator's decision." />
      <InboxTabs current="extraHours" counts={counts} />

      <div className="col ehi-page">
        <Window title="Search and filters" icon="search">
          <form className="col" role="search" aria-label="Search and filter extra-hours requests" onSubmit={searchNow}>
            <div className="row ehi-top">
              <Field
                id="ehi-search"
                label="Student ID"
                type="search"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                onKeyDown={onSearchKey}
                placeholder="64-12345"
                help="Results update as you type. Enter searches now, Esc clears."
                autoComplete="off"
                className="ehi-search"
              />
              <button
                type="button"
                className="btn ehi-btn"
                onClick={() => setShowFilters((shown) => !shown)}
                aria-expanded={showFilters}
                aria-controls="ehi-filters"
              >
                <i className="ic ic-list" aria-hidden="true" />
                {showFilters ? 'Hide filters' : `Show filters${hiddenCount > 0 ? ` (${hiddenCount})` : ''}`}
              </button>
              <button type="button" className="btn ehi-btn" onClick={clearFilters} disabled={!hasAny && !searchText}>
                <i className="ic ic-x" aria-hidden="true" />
                Clear filters
              </button>
            </div>
            <div className="ehi-grid" id="ehi-filters" hidden={!showFilters}>
              <Field id="ehi-advisor" label="Requested by" as="select" value={filters.advisor} onChange={(event) => setParams({ advisor: event.target.value })}>
                <option value="">All advisors</option>
                {filters.advisor && !advisors.some((advisor) => advisor.id === filters.advisor) && <option value={filters.advisor}>Selected advisor</option>}
                {advisors.map((advisor) => (
                  <option key={advisor.id} value={advisor.id}>
                    {advisor.fullName}
                  </option>
                ))}
              </Field>
              <Field
                id="ehi-decision"
                label="Coordinator decision"
                as="select"
                value={filters.decision}
                onChange={(event) => setParams({ decision: event.target.value })}
              >
                <option value="">All decisions</option>
                {DECISIONS.map((decision) => (
                  <option key={decision} value={decision}>
                    {decision}
                  </option>
                ))}
              </Field>
              <Field id="ehi-option" label="Settlement option" as="select" value={filters.option} onChange={(event) => setParams({ option: event.target.value })}>
                <option value="">All options</option>
                {SETTLEMENT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
                <option value={NONE}>Not chosen yet</option>
              </Field>
              <Field id="ehi-status" label="Settlement status" as="select" value={filters.status} onChange={(event) => setParams({ status: event.target.value })}>
                <option value="">All statuses</option>
                {SETTLEMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
                <option value={NONE}>None yet</option>
              </Field>
            </div>
            {!showFilters && hiddenCount > 0 && <span className="help">Filters are hidden but still applied. Clear filters removes them.</span>}
          </form>
        </Window>

        <Window title="EXTRA_HOURS_REQUESTS.DB" icon="list" bodyClassName={null} footer={footer}>
          {view.status === 'loading' && (
            <div className="win-b col ehi-state" role="status">
              <p className="px" style={{ margin: 0, fontSize: 13 }}>
                Loading
                <span className="cur" style={{ marginLeft: 8 }} />
              </p>
            </div>
          )}

          {view.status === 'error' && (
            <div className="win-b col ehi-state">
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col" style={{ gap: 6 }}>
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
              {chips.length > 0 && (
                <div className="row ehi-active" aria-label="Active search and filters">
                  <span className="lbl">Active:</span>
                  {chips.map((chip) => (
                    <span key={chip} className="chip blue plain">
                      {chip}
                    </span>
                  ))}
                </div>
              )}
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
