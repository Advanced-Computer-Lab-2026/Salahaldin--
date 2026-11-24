import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { pendingWorkApi } from '../../services/pendingWorkApi.js';
import { BLOCKER_TONES, splitBlockingStep } from '../../config/advisingWorkflow.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime, formatRelative } from '../../utils/formatDate.js';
import './PendingWorkPage.css';

/*
 * Coordinator "Pending work" (req 122): every student's workflow status, blocking step and requests
 * awaiting action, grouped by student type, request type or Advisor. Every status is computed by the
 * server from completed actions (WorkflowStatusService), so nothing here can be edited by hand.
 * Search and filters narrow the students in every grouping; a row opens the student's details.
 * The Normal students group also counts this term's group swaps by status (open and completed, as req 122 asks).
 */

const swapLine = (swaps = []) => {
  const count = (status) => swaps.find((s) => s.status === status)?.count || 0;
  return ` · group swaps this term: ${count('Open')} open, ${count('Completed')} completed`;
};

const GROUPINGS = [
  { key: 'type', label: 'Student type' },
  { key: 'request', label: 'Request type' },
  { key: 'advisor', label: 'Advisor' }
];

const WAITING_TONES = { Coordinator: 'violet', Advisor: 'green', Student: 'amber', 'Swap partner': 'blue' };

// Where the Coordinator acts on a request of this type, when that page exists.
const REQUEST_LINKS = {
  'Mandatory Course Removal': (id) => `/coordinator/inbox/removals/${id}`,
  'Exit Exam': (id) => `/coordinator/inbox/exit-exams/${id}`,
  'Graduation Plan': (id) => `/coordinator/inbox/plans/${id}`
};

const FILTER_KEYS = ['search', 'studentType', 'status', 'requestType', 'advisor', 'waiting'];
const NO_ADVISOR = 'none';

function stepCell(row) {
  const step = splitBlockingStep(row.blockingStep);
  return (
    <span className="row pending-step">
      {step.who && <span className={`chip plain ${BLOCKER_TONES[step.who]}`}>{step.who}</span>}
      <span className={step.who || row.isBlocked ? '' : 'mut'}>{row.isBlocked ? step.action : 'Nothing is blocking'}</span>
    </span>
  );
}

function requestsCell(row) {
  if (row.pendingRequests.length === 0) return <span className="mut">None</span>;
  return (
    <span className="col pending-requests">
      {row.pendingRequests.map((r) => (
        <span key={`${r.type}-${r.id}`} className="row wrap pending-request">
          <span className="chip amber">{r.type}</span>
          <span className="sub">
            {[r.detail, `waits on ${r.waitingOn.toLowerCase()}`, `since ${formatDate(r.since)}`].filter(Boolean).join(' · ')}
          </span>
        </span>
      ))}
    </span>
  );
}

const STUDENT_COLUMNS = [
  {
    key: 'student',
    header: 'Student',
    width: 'minmax(0, 1.1fr)',
    render: (s) => (
      <>
        <b style={{ fontWeight: 400 }}>{s.fullName}</b>
        <span className="sub">
          {[s.studentId, s.major, s.currentSemester ? `Semester ${s.currentSemester}` : null].filter(Boolean).join(' · ')}
        </span>
        {!s.isActive && <span className="chip red">Deactivated</span>}
      </>
    )
  },
  {
    key: 'advisor',
    header: 'Advisor',
    width: '160px',
    render: (s) =>
      s.studentType === 'Advising' ? s.assignedAdvisor?.fullName || <span className="mut">Not assigned</span> : <span className="mut">—</span>
  },
  {
    key: 'status',
    header: 'Workflow status · blocking step',
    width: 'minmax(0, 1.3fr)',
    render: (s) => (
      <span className="col" style={{ gap: 8, alignItems: 'flex-start' }}>
        <span className={`${statusChipClass(s.workflowStatus)} pending-status`}>{s.workflowStatus}</span>
        {stepCell(s)}
      </span>
    )
  },
  { key: 'requests', header: 'Requests awaiting action', width: 'minmax(0, 1.5fr)', render: requestsCell },
  {
    key: 'updated',
    header: 'Last update',
    width: '140px',
    render: (s) =>
      s.lastUpdate ? (
        <>
          {formatRelative(s.lastUpdate)}
          <span className="sub">{formatDateTime(s.lastUpdate)}</span>
        </>
      ) : (
        <span className="mut">No activity yet</span>
      )
  }
];

export default function PendingWorkPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const grouping = GROUPINGS.some((g) => g.key === searchParams.get('group')) ? searchParams.get('group') : 'type';
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);
  const hasFilters = FILTER_KEYS.some((key) => filters[key]);

  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');
  const [searchText, setSearchText] = useState(filters.search);

  const load = useCallback(async ({ signal, keep = false, message = '' } = {}) => {
    if (keep) setRefreshing(true);
    try {
      const data = await pendingWorkApi.get({ signal });
      setView({ status: 'ready', data, error: '' });
      if (message) setToast(message);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setView((current) => (keep && current.data ? { ...current, error: err.message } : { status: 'error', data: null, error: err.message }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

  // One URL update for several parameters: two setSearchParams calls in a row would overwrite each other.
  const setParams = useCallback(
    (values) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          Object.entries(values).forEach(([name, value]) => {
            if (value) next.set(name, value);
            else next.delete(name);
          });
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );
  const setParam = useCallback((name, value) => setParams({ [name]: value }), [setParams]);

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === filters.search) return undefined;
    const timer = setTimeout(() => setParam('search', typed), 250);
    return () => clearTimeout(timer);
  }, [searchText, filters.search, setParam]);

  const clearFilters = () => {
    setSearchText('');
    setSearchParams(grouping === 'type' ? {} : { group: grouping }, { replace: true });
  };

  const data = view.data;
  const students = data?.students || [];

  const advisors = useMemo(() => {
    const map = new Map();
    students.forEach((s) => s.assignedAdvisor && map.set(String(s.assignedAdvisor.id), s.assignedAdvisor));
    return [...map.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students]);

  const statusOptions = useMemo(() => {
    if (!data) return [];
    if (filters.studentType) return data.statuses[filters.studentType];
    return [...new Set([...data.statuses.Normal, ...data.statuses.Advising])];
  }, [data, filters.studentType]);

  const visible = useMemo(() => {
    const text = filters.search.toLowerCase();
    return students.filter((s) => {
      if (text && ![s.fullName, s.gucEmail, s.studentId].some((v) => (v || '').toLowerCase().includes(text))) return false;
      if (filters.studentType && s.studentType !== filters.studentType) return false;
      if (filters.status && s.workflowStatus !== filters.status) return false;
      if (filters.requestType && !s.pendingRequests.some((r) => r.type === filters.requestType)) return false;
      if (filters.advisor === NO_ADVISOR && (s.studentType !== 'Advising' || s.assignedAdvisor)) return false;
      if (filters.advisor && filters.advisor !== NO_ADVISOR && String(s.assignedAdvisor?.id) !== filters.advisor) return false;
      if (filters.waiting && !s.isBlocked && s.pendingRequests.length === 0) return false;
      return true;
    });
  }, [students, filters]);

  const kpis = useMemo(() => {
    const requests = students.flatMap((s) => s.pendingRequests);
    return {
      students: students.length,
      blocked: students.filter((s) => s.isBlocked).length,
      requests: requests.length,
      mine:
        requests.filter((r) => r.waitingOn === 'Coordinator').length +
        students.filter((s) => s.blockingStep.startsWith('Coordinator') && !s.pendingRequests.some((r) => r.waitingOn === 'Coordinator')).length
    };
  }, [students]);

  const groups = useMemo(() => {
    if (!data) return [];
    if (grouping === 'type') {
      return data.groups.byStudentType.map((g) => ({
        key: g.studentType,
        title: `${g.studentType.toUpperCase()}_STUDENTS`,
        heading: `${g.studentType} students`,
        summary: `${g.students} students · ${g.blocked} blocked · ${g.pendingRequests} open requests${
          g.studentType === 'Normal' ? swapLine(data.groups.swaps) : ''
        }`,
        statusCounts: g.byStatus,
        rows: visible.filter((s) => s.studentType === g.studentType)
      }));
    }
    if (grouping === 'request') {
      return data.groups.byRequestType.map((g) => ({
        key: g.type,
        title: g.type.toUpperCase().replace(/ /g, '_'),
        heading: g.type,
        waitingOn: g.waitingOn,
        summary: `${g.count} open · waits on ${g.waitingOn.toLowerCase()}${g.oldestSince ? ` · oldest since ${formatDate(g.oldestSince)}` : ''}`,
        requestType: g.type,
        rows: visible.filter((s) => s.pendingRequests.some((r) => r.type === g.type))
      }));
    }
    return data.groups.byAdvisor.map((g) => ({
      key: g.advisor ? String(g.advisor.id) : NO_ADVISOR,
      title: g.advisor ? g.advisor.fullName.toUpperCase().replace(/ /g, '_') : 'NO_ADVISOR',
      heading: g.advisor ? g.advisor.fullName : 'No advisor assigned',
      subheading: g.advisor?.gucEmail,
      summary: `${g.students} advising students · ${g.blocked} blocked · ${g.waitingOnAdvisor} waiting on the advisor · ${g.pendingRequests} open requests`,
      rows: visible.filter(
        (s) => s.studentType === 'Advising' && (g.advisor ? String(s.assignedAdvisor?.id) === String(g.advisor.id) : !s.assignedAdvisor)
      )
    }));
  }, [data, grouping, visible]);

  const chips = [];
  if (filters.search) chips.push(`Search: ${filters.search}`);
  if (filters.studentType) chips.push(`Type: ${filters.studentType}`);
  if (filters.status) chips.push(`Status: ${filters.status}`);
  if (filters.requestType) chips.push(`Request: ${filters.requestType}`);
  if (filters.advisor) chips.push(`Advisor: ${filters.advisor === NO_ADVISOR ? 'No advisor assigned' : advisors.find((a) => String(a.id) === filters.advisor)?.fullName || 'Selected advisor'}`);
  if (filters.waiting) chips.push('Only students with something waiting');

  const ready = view.status === 'ready';
  const show = (value) => (ready ? value : '–');
  const closeToast = useCallback(() => setToast(''), []);

  return (
    <Shell
      path={['COORDINATOR', 'PENDING_WORK']}
      showBack={false}
      tip="Statuses come from what was actually done, so no one can change them by hand. Open a row to see the student."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'TERM', value: data?.academicTerm?.label || '–' },
        { label: 'WAITING ON YOU', value: show(kpis.mine) }
      ]}
    >
      <PageHead
        title="Pending work"
        subtitle={data?.academicTerm ? `Every student's workflow in ${data.academicTerm.label}, and what is waiting for whom.` : "Every student's workflow and what is waiting for whom."}
        actions={
          <>
            {data?.generatedAt && <span className="help">Updated {formatRelative(data.generatedAt).toLowerCase()}</span>}
            <button type="button" className="btn" onClick={() => load({ keep: true, message: 'Pending work refreshed.' })} disabled={!ready || refreshing}>
              <i className="ic ic-clock" aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </>
        }
      />

      <div className="g4">
        <div className="kpi">
          <span>Students</span>
          <b>{show(kpis.students)}</b>
          <small>Normal and advising</small>
        </div>
        <div className="kpi">
          <span>Blocked</span>
          <b>{show(kpis.blocked)}</b>
          <small>Someone must act next</small>
        </div>
        <div className="kpi">
          <span>Open requests</span>
          <b>{show(kpis.requests)}</b>
          <small>Awaiting an action</small>
        </div>
        <div className="kpi">
          <span>Waiting on you</span>
          <b>{show(kpis.mine)}</b>
          <small>
            <Link to="/coordinator/inbox">Open the requests inbox</Link>
          </small>
        </div>
      </div>

      {view.status === 'loading' && (
        <Window title="PENDING_WORK.DB" icon="grid">
          <div className="col pending-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading pending work
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load pending work</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => { setView({ status: 'loading', data: null, error: '' }); load(); }}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {ready && view.error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>Could not refresh: {view.error} The figures below are from {formatRelative(data.generatedAt).toLowerCase()}.</span>
        </div>
      )}

      {ready && (
        <>
          <Window title="Group and filter" icon="search">
            <form className="col" role="search" aria-label="Search and filter pending work" onSubmit={(e) => e.preventDefault()}>
              <div className="row wrap">
                <div className="col" style={{ gap: 6 }}>
                  <span className="lbl" id="pending-group-label">Group by</span>
                  <div className="seg" role="group" aria-labelledby="pending-group-label">
                    {GROUPINGS.map((g) => (
                      <button key={g.key} type="button" className={grouping === g.key ? 'on' : ''} aria-pressed={grouping === g.key} onClick={() => setParam('group', g.key === 'type' ? '' : g.key)}>
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>
                <Field
                  id="pending-search"
                  label="Search"
                  type="search"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Student ID (64-12345), name or GUC email"
                  autoComplete="off"
                  className="pending-search"
                />
                <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={clearFilters} disabled={!hasFilters && !searchText}>
                  <i className="ic ic-x" aria-hidden="true" />
                  Clear filters
                </button>
              </div>
              <div className="pending-filter-grid">
                <Field id="pending-type" label="Student type" as="select" value={filters.studentType} onChange={(e) => setParams({ studentType: e.target.value, status: '' })}>
                  <option value="">All students</option>
                  <option value="Normal">Normal students</option>
                  <option value="Advising">Advising students</option>
                </Field>
                <Field id="pending-status" label="Workflow status" as="select" value={filters.status} onChange={(e) => setParam('status', e.target.value)}>
                  <option value="">All statuses</option>
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Field>
                <Field id="pending-request" label="Request awaiting action" as="select" value={filters.requestType} onChange={(e) => setParam('requestType', e.target.value)}>
                  <option value="">Any or none</option>
                  {data.requestTypes.map((r) => (
                    <option key={r.type} value={r.type}>
                      {r.type}
                    </option>
                  ))}
                </Field>
                <Field id="pending-advisor" label="Advisor" as="select" value={filters.advisor} onChange={(e) => setParam('advisor', e.target.value)}>
                  <option value="">All advisors</option>
                  <option value={NO_ADVISOR}>No advisor assigned</option>
                  {advisors.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.fullName}
                    </option>
                  ))}
                </Field>
              </div>
              <Checkbox checked={Boolean(filters.waiting)} onChange={(e) => setParam('waiting', e.target.checked ? '1' : '')}>
                Only students who are blocked or have a request waiting
              </Checkbox>
            </form>
          </Window>

          {chips.length > 0 && (
            <div className="row wrap pending-active" aria-label="Active filters">
              <span className="lbl">Active:</span>
              {chips.map((chip) => (
                <span key={chip} className="chip blue plain">
                  {chip}
                </span>
              ))}
              <span className="mut" aria-live="polite">
                {visible.length} of {students.length} students match
              </span>
            </div>
          )}

          {groups.map((group) => (
            <Window
              key={group.key}
              title={`${group.title}.DB`}
              icon={grouping === 'advisor' ? 'user' : grouping === 'request' ? 'inbox' : 'list'}
              bodyClassName={null}
              footer={
                <>
                  <span aria-live="polite">
                    Showing {group.rows.length} {group.rows.length === 1 ? 'student' : 'students'}
                  </span>
                  <span className="sp" />
                  <span className="mut">{group.summary}</span>
                </>
              }
            >
              <div className="win-b col pending-group-head">
                <div className="row wrap" style={{ gap: 10 }}>
                  <b className="px" style={{ fontSize: 12 }}>{group.heading.toUpperCase()}</b>
                  {group.subheading && <span className="mut pending-email">{group.subheading}</span>}
                  {group.waitingOn && <span className={`chip plain ${WAITING_TONES[group.waitingOn] || ''}`.trim()}>Waits on {group.waitingOn.toLowerCase()}</span>}
                </div>
                {group.statusCounts && (
                  <div className="row wrap pending-counts" aria-label={`${group.heading} by status`}>
                    {group.statusCounts.map((c) => (
                      <button
                        key={c.status}
                        type="button"
                        className={`chip ${statusChipClass(c.status).replace('chip', '').trim()} pending-count`.trim()}
                        aria-pressed={filters.status === c.status}
                        onClick={() =>
                          setParams({ studentType: group.key, status: filters.status === c.status ? '' : c.status })
                        }
                      >
                        {c.status} · {c.count}
                      </button>
                    ))}
                  </div>
                )}
                {group.requestType && REQUEST_LINKS[group.requestType] && group.rows.length > 0 && (
                  <span className="help">Open a request below to decide it, or open the student from the row.</span>
                )}
              </div>
              <DataTable
                label={group.heading}
                className="pending-table"
                columns={
                  group.requestType && REQUEST_LINKS[group.requestType]
                    ? [
                        ...STUDENT_COLUMNS.slice(0, 3),
                        {
                          key: 'open',
                          header: 'Request',
                          width: 'minmax(0, 1.5fr)',
                          render: (s) => (
                            <span className="col pending-requests">
                              <Link className="btn sm" to={`/coordinator/people/${s.id}`}>
                                <i className="ic ic-user" aria-hidden="true" />
                                Student details
                              </Link>
                              {s.pendingRequests
                                .filter((r) => r.type === group.requestType)
                                .map((r) => (
                                  <Link key={r.id} className="btn sm" to={REQUEST_LINKS[r.type](r.id)}>
                                    <i className="ic ic-file" aria-hidden="true" />
                                    {r.detail || 'Open'} · {formatDate(r.since)}
                                  </Link>
                                ))}
                            </span>
                          )
                        },
                        STUDENT_COLUMNS[4]
                      ]
                    : STUDENT_COLUMNS
                }
                rows={group.rows}
                getRowKey={(s) => s.id}
                // Rows that hold request links cannot be one big button, so they open on a click outside the links
                // and keep the links reachable by keyboard; every other row is a real button (THEME.md 7.9).
                {...(group.requestType && REQUEST_LINKS[group.requestType]
                  ? { onRowPick: (s) => navigate(`/coordinator/people/${s.id}`) }
                  : {
                      onRowClick: (s) => navigate(`/coordinator/people/${s.id}`),
                      getRowLabel: (s) => `Open ${s.fullName}'s details`
                    })}
                emptyTitle={hasFilters ? 'No matches' : 'Nothing here'}
                emptyMessage={hasFilters ? 'No student in this group matches the filters.' : grouping === 'request' ? 'No request of this type is waiting.' : 'No students in this group.'}
              />
            </Window>
          ))}
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
