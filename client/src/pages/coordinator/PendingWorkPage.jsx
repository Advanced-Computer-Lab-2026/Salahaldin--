import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import { QuickViews } from '../../components/ui/FilterBar.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
import { pendingWorkApi } from '../../services/pendingWorkApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDateTime, formatDay, formatRelative, formatTime } from '../../utils/formatDate.js';
import './PendingWorkPage.css';

const PICK_LABEL = { type: 'Student type', request: 'Request type', advisor: 'Advisor' };

const GROUPINGS = [
  { value: 'type', label: 'Student type' },
  { value: 'request', label: 'Request type' },
  { value: 'advisor', label: 'Advisor' }
];

const REQUESTS = [
  { type: 'Mandatory Course Removal', group: 'Course removal' },
  { type: 'Extra Hours', group: 'Extra hours' },
  { type: 'Slot Change', group: 'Slot change' },
  { type: 'Exit Exam', group: 'Exit exam' },
  { type: 'Graduation Plan', group: 'Graduation plan' },
  { type: 'Swap Request', group: 'Swap request' },
  { type: 'Extra Hours Payment', group: 'Extra hours payment' }
];
const requestName = (type) => REQUESTS.find((r) => r.type === type)?.group || type;

const NO_ADVISOR = 'none';
const NOTHING_BLOCKS = 'None';

const yours = (s) => s.blockingStep.startsWith('Coordinator');

const swapLine = (swaps = []) => {
  const count = (status) => swaps.find((s) => s.status === status)?.count || 0;
  return ` · group swaps this term: ${count('Open')} open, ${count('Completed')} completed`;
};

const COLUMNS = [
  {
    key: 'student',
    header: 'Student',
    width: 'minmax(0, 1fr)',
    sortKey: 'student',
    render: (s) => (
      <>
        <span className="nm">{s.fullName}</span>
        <span className="sub">{[s.studentId, `${s.studentType} student`].filter(Boolean).join(' · ')}</span>
        {!s.isActive && <span className="chip red">Deactivated</span>}
      </>
    )
  },
  {
    key: 'advisor',
    header: 'Advisor',
    width: 'minmax(0, .6fr)',
    sortKey: 'advisor',
    render: (s) => (s.studentType !== 'Advising' ? <span className="mut">—</span> : s.assignedAdvisor?.fullName || <span className="pw-noadv">No advisor</span>)
  },
  { key: 'status', header: 'Workflow status', width: '340px', sortKey: 'status', render: (s) => <span className={statusChipClass(s.workflowStatus)}>{s.workflowStatus}</span> },
  {
    key: 'blocking',
    header: 'Blocking step',
    width: 'minmax(0, 1.15fr)',
    sortKey: 'blocking',
    render: (s) =>
      s.blockingStep === NOTHING_BLOCKS ? (
        <span className="pw-blk none">Nothing blocks it</span>
      ) : (
        <span className="pw-blk">
          {yours(s) && <b>Your turn:</b>} {s.blockingStep}
        </span>
      )
  },
  {
    key: 'waiting',
    header: 'Waiting',
    width: 'minmax(0, .85fr)',
    sortKey: 'waiting',
    render: (s) =>
      s.pendingRequests.length ? (
        <span className="pw-wait">{[...new Set(s.pendingRequests.map((r) => requestName(r.type)))].join(', ')}</span>
      ) : (
        <span className="mut">—</span>
      )
  },
  {
    key: 'updated',
    header: 'Last update',
    width: '92px',
    sortKey: 'updated',
    render: (s) => (s.lastUpdate ? <span title={formatDateTime(s.lastUpdate)}>{formatDay(s.lastUpdate)}</span> : <span className="mut">—</span>)
  }
];

// What each column sorts by.
const PICK = {
  student: (s) => (s.fullName || '').toLowerCase(),
  advisor: (s) => (s.studentType !== 'Advising' ? '~~' : (s.assignedAdvisor?.fullName || '~').toLowerCase()),
  status: (s) => s.workflowStatus || '',
  blocking: (s) => (s.blockingStep === NOTHING_BLOCKS ? '~' : s.blockingStep || ''),
  waiting: (s) => s.pendingRequests.length,
  updated: (s) => (s.lastUpdate ? new Date(s.lastUpdate).getTime() : 0)
};
const day = (value) => (value ? String(value).slice(0, 10) : '');
const NO_FILTERS = { status: '', blocking: '', from: '', to: '' };

// The picked group, with its own search, filters, sort and pages (the list standard).
function Group({ group, groups, grouping, onPick, navigate }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState(NO_FILTERS);
  const set = (key) => (v) => setF((cur) => ({ ...cur, [key]: v }));
  const { sort, onSort, sortRows } = useSort('updated', 'desc', ['updated', 'waiting']);
  const statusOptions = useMemo(() => [...new Set(group.rows.map((s) => s.workflowStatus).filter(Boolean))].sort(), [group.rows]);
  const blockingOptions = useMemo(() => {
    const steps = [...new Set(group.rows.map((s) => s.blockingStep).filter((b) => b && b !== NOTHING_BLOCKS))].sort();
    return [...steps.map((b) => ({ value: b, label: b })), { value: NOTHING_BLOCKS, label: 'Nothing blocks it' }];
  }, [group.rows]);
  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    const compact = text.replace(/-/g, '');
    const badDates = f.from && f.to && f.from > f.to;
    const rows = group.rows.filter((s) => {
      if (text && ![s.fullName, s.gucEmail, s.studentId].some((v) => (v || '').toLowerCase().includes(text)) && !(s.studentId || '').replace(/-/g, '').includes(compact)) return false;
      if (f.status && s.workflowStatus !== f.status) return false;
      if (f.blocking && s.blockingStep !== f.blocking) return false;
      if (!badDates && f.from && day(s.lastUpdate) < f.from) return false;
      if (!badDates && f.to && day(s.lastUpdate) > f.to) return false;
      return true;
    });
    return sortRows(rows, PICK);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.rows, q, f, sort]);
  const { pageRows, pager } = usePagedRows(shown, { id: 'pendingWork', resetKey: JSON.stringify([sort, q, f]), defaultSize: 5 });
  return (
    <div className="sect pw-group">
      <div className="row wrap pw-pick">
        <span className="pw-pl" id="pw-show-l">
          {PICK_LABEL[grouping]}
        </span>
        <Dropdown
          id="pw-show"
          className="pw-dd"
          label={PICK_LABEL[grouping]}
          labelledBy="pw-show-l"
          anyLabel={null}
          value={group.key}
          options={groups.map((g) => ({ value: g.key, label: `${g.heading} (${g.rows.length})` }))}
          onChange={onPick}
        />
        <span className="mut">{group.summary}</span>
      </div>
      <DefsToolbar
        search={{ label: `Search ${group.heading} by student ID or name`, placeholder: 'Student ID or name', value: q, onChange: setQ }}
        filters={[
          { key: 'status', label: 'Workflow status', value: f.status, options: statusOptions.map((x) => ({ value: x, label: x })), onChange: set('status') },
          { key: 'blocking', label: 'Blocking step', value: f.blocking, options: blockingOptions, onChange: set('blocking') },
          { key: 'from', label: 'Last update from', type: 'date', value: f.from, chip: (v) => `from ${formatDay(v)}`, onChange: set('from') },
          { key: 'to', label: 'Last update to', type: 'date', value: f.to, chip: (v) => `to ${formatDay(v)}`, onChange: set('to') }
        ]}
        onClearAll={() => {
          setQ('');
          setF(NO_FILTERS);
        }}
      />
      <SortTable
        label={group.heading}
        className="pw-table"
        columns={COLUMNS}
        rows={pageRows}
        sort={sort}
        onSort={onSort}
        getRowKey={(s) => s.id}
        onRowClick={(s) => navigate(`/coordinator/people/${s.id}`)}
        getRowLabel={(s) => `Open ${s.fullName}`}
      />
      {pager.total > 0 && (
        <div className="lp-foot">
          <ListPager pager={pager} label={`${group.heading} pages`} />
        </div>
      )}
    </div>
  );
}

export default function PendingWorkPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const grouping = GROUPINGS.some((g) => g.value === searchParams.get('group')) ? searchParams.get('group') : 'type';

  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async ({ signal, keep = false, message = '' } = {}) => {
    if (keep) setRefreshing(true);
    try {
      const data = await pendingWorkApi.get({ signal });
      setView({ status: 'ready', data, error: '' });
      if (message) setToast(message);
    } catch (err) {
      if (err.name === 'AbortError') return;
      const error = cleanMessage(err.message);
      setView((current) => (keep && current.data ? { ...current, error } : { status: 'error', data: null, error }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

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

  const data = view.data;
  const students = useMemo(() => data?.students || [], [data]);

  const advisors = useMemo(() => {
    const map = new Map();
    students.forEach((s) => s.assignedAdvisor && map.set(String(s.assignedAdvisor.id), s.assignedAdvisor));
    return [...map.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students]);

  const groups = useMemo(() => {
    if (!data) return [];
    const summary = (rows, extra = '') => {
      const blocked = rows.filter((s) => s.isBlocked).length;
      // the picker already shows how many students; this only says what is blocked
      return `${blocked ? `${blocked} blocked` : 'Nothing blocked'}${extra}`;
    };
    let list;
    if (grouping === 'request') {
      list = [
        ...REQUESTS.map((r) => ({ key: r.type, heading: r.group, rows: students.filter((s) => s.pendingRequests.some((p) => p.type === r.type)) })),
        { key: 'none', heading: 'No request waiting', rows: students.filter((s) => s.pendingRequests.length === 0) }
      ].map((g) => ({ ...g, summary: summary(g.rows) }));
    } else if (grouping === 'advisor') {
      list = [
        ...advisors.map((a) => ({
          key: String(a.id),
          heading: a.fullName,
          rows: students.filter((s) => s.studentType === 'Advising' && String(s.assignedAdvisor?.id) === String(a.id))
        })),
        { key: NO_ADVISOR, heading: 'No advisor', rows: students.filter((s) => s.studentType === 'Advising' && !s.assignedAdvisor) },
        { key: 'normal', heading: 'Normal students', rows: students.filter((s) => s.studentType === 'Normal'), extra: swapLine(data.groups?.swaps) }
      ].map((g) => ({ ...g, summary: summary(g.rows, g.extra) }));
    } else {
      list = [
        { key: 'Advising', heading: 'Advising students', rows: students.filter((s) => s.studentType === 'Advising') },
        { key: 'Normal', heading: 'Normal students', rows: students.filter((s) => s.studentType === 'Normal'), extra: swapLine(data.groups?.swaps) }
      ].map((g) => ({ ...g, summary: summary(g.rows, g.extra) }));
    }
    return list.filter((g) => g.rows.length > 0);
  }, [data, grouping, students, advisors]);

  const picked = groups.find((g) => g.key === searchParams.get('show')) || groups[0];

  const ready = view.status === 'ready';
  const closeToast = useCallback(() => setToast(''), []);
  const updated = data?.generatedAt
    ? formatRelative(data.generatedAt).startsWith('Today')
      ? formatTime(data.generatedAt)
      : formatDateTime(data.generatedAt)
    : '';

  return (
    <Shell
      path={['COORDINATOR', 'PENDING_WORK']}
      help="Statuses come from what was actually done, so no one can change them by hand. Open a row to see the student."
    >
      <PageHead
        title="Pending work"
        subtitle={data?.academicTerm?.label}
        actions={
          <>
            {updated && <span className="pw-upd">Updated {updated}</span>}
            <button type="button" className="btn" onClick={() => load({ keep: true, message: 'Pending work updated.' })} disabled={!ready || refreshing}>
              <i className="ic ic-clock" aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </>
        }
      />

      {view.status === 'loading' && (
        <Window label="Pending work">
          <div className="col pw-state" role="status">
            <p className="px pw-loading">
              Loading pending work
              <span className="cur" />
            </p>
          </div>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load pending work</b>
            <span>{view.error}</span>
            <div>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setView({ status: 'loading', data: null, error: '' });
                  load();
                }}
              >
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
          <span>
            Could not refresh: {view.error} The list below is from {updated}.
          </span>
        </div>
      )}

      {ready && (
        <Window label="Pending work" bodyClassName={null} className="s3">
          <div className="rescap pw-cap" aria-live="polite">
            <span className="pw-lab">Group by</span>
            <QuickViews label="Group by" value={grouping} options={GROUPINGS} onChange={(v) => setParams({ group: v === 'type' ? '' : v, show: '' })} />
          </div>

          {picked && (
            <Group
              key={`${grouping}-${picked.key}`}
              group={picked}
              groups={groups}
              grouping={grouping}
              onPick={(v) => setParam('show', v === groups[0]?.key ? '' : v)}
              navigate={navigate}
            />
          )}

          {groups.length === 0 && (
            <div className="emp3">
              <span>No students yet.</span>
            </div>
          )}
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
