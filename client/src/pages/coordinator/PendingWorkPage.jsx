import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { QuickViews } from '../../components/ui/FilterBar.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
import Pager, { FOLD_PAGE_SIZE, rangeText, usePaged } from '../../components/ui/Pager.jsx';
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

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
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
    render: (s) => (s.studentType !== 'Advising' ? <span className="mut">—</span> : s.assignedAdvisor?.fullName || <span className="pw-noadv">No advisor</span>)
  },
  { key: 'status', header: 'Workflow status', width: '340px', render: (s) => <span className={statusChipClass(s.workflowStatus)}>{s.workflowStatus}</span> },
  {
    key: 'blocking',
    header: 'Blocking step',
    width: 'minmax(0, 1.15fr)',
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
    render: (s) => (s.lastUpdate ? <span title={formatDateTime(s.lastUpdate)}>{formatDay(s.lastUpdate)}</span> : <span className="mut">—</span>)
  }
];

function Group({ group, groups, grouping, onPick, navigate }) {
  const paged = usePaged(group.rows, FOLD_PAGE_SIZE, group.rows.length);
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
      <DataTable
        label={group.heading}
        className="pw-table"
        columns={COLUMNS}
        rows={paged.rows}
        getRowKey={(s) => s.id}
        onRowClick={(s) => navigate(`/coordinator/people/${s.id}`)}
        getRowLabel={(s) => `Open ${s.fullName}`}
      />
      {paged.pages > 1 && (
        <div className="pager-foot">
          <Pager paged={paged} label={`${group.heading} pages`} range={rangeText(paged, 'students')} />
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
        <Window label="Pending work" bodyClassName={null}>
          <div className="rescap pw-cap" aria-live="polite">
            <span className="pw-lab">Group by</span>
            <QuickViews label="Group by" value={grouping} options={GROUPINGS} onChange={(v) => setParams({ group: v === 'type' ? '' : v, show: '' })} />
            <span className="sp" />
            <b>{plural(students.length, 'student', 'students')}</b>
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
