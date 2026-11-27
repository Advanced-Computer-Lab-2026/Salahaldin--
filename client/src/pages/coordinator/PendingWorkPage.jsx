import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { QuickViews } from '../../components/ui/FilterBar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Fold, { FoldAll } from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import { pendingWorkApi } from '../../services/pendingWorkApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDateTime, formatDay, formatRelative, formatTime } from '../../utils/formatDate.js';
import './PendingWorkPage.css';

const GROUPINGS = [
  { value: 'type', label: 'Student type' },
  { value: 'request', label: 'Request type' },
  { value: 'advisor', label: 'Advisor' }
];

const REQUESTS = [
  { type: 'Extra Hours', group: 'Extra hours', card: 'Extra hours', to: '/coordinator/inbox/extra-hours' },
  { type: 'Slot Change', group: 'Slot change', card: 'Slot changes', to: '/coordinator/inbox/slot-changes' },
  { type: 'Mandatory Course Removal', group: 'Course removal', card: 'Course removals', to: '/coordinator/inbox' },
  { type: 'Exit Exam', group: 'Exit exam', card: 'Exit exams', to: '/coordinator/inbox/exit-exams' },
  { type: 'Graduation Plan', group: 'Graduation plan', card: 'Graduation plans', to: '/coordinator/inbox/plans' },
  { type: 'Swap Request', group: 'Swap request' },
  { type: 'Extra Hours Payment', group: 'Extra hours payment' }
];
const CARD_ORDER = ['Mandatory Course Removal', 'Extra Hours', 'Slot Change', 'Exit Exam', 'Graduation Plan'];
const requestName = (type) => REQUESTS.find((r) => r.type === type)?.group || type;

const FILTER_KEYS = ['search', 'status', 'blocking', 'from', 'to'];
const NO_ADVISOR = 'none';
const NOTHING_BLOCKS = 'None';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const yours = (s) => s.blockingStep.startsWith('Coordinator');
const day = (value) => (value ? String(value).slice(0, 10) : '');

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

// What each column sorts by (one sort for every group).
const PICK = {
  student: (s) => (s.fullName || '').toLowerCase(),
  advisor: (s) => (s.studentType !== 'Advising' ? '~~' : (s.assignedAdvisor?.fullName || '~').toLowerCase()),
  status: (s) => s.workflowStatus || '',
  blocking: (s) => (s.blockingStep === NOTHING_BLOCKS ? '~' : s.blockingStep || ''),
  waiting: (s) => s.pendingRequests.length,
  updated: (s) => (s.lastUpdate ? new Date(s.lastUpdate).getTime() : 0)
};

// Each group has its own search and filters.
function Group({ group, navigate, grouping, sort, onSort, sortRows, statusOptions, blockingOptions }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState({ status: '', blocking: '', from: '', to: '' });
  const set = (key) => (v) => setF((cur) => ({ ...cur, [key]: v }));
  const filtered = useMemo(() => {
    const text = q.trim().toLowerCase();
    const compact = text.replace(/-/g, '');
    const badDates = f.from && f.to && f.from > f.to;
    return group.rows.filter((s) => {
      if (text && ![s.fullName, s.gucEmail, s.studentId].some((v) => (v || '').toLowerCase().includes(text)) && !(s.studentId || '').replace(/-/g, '').includes(compact)) return false;
      if (f.status && s.workflowStatus !== f.status) return false;
      if (f.blocking && s.blockingStep !== f.blocking) return false;
      if (!badDates && f.from && day(s.lastUpdate) < f.from) return false;
      if (!badDates && f.to && day(s.lastUpdate) > f.to) return false;
      return true;
    });
  }, [group.rows, q, f]);
  const sorted = useMemo(() => sortRows(filtered, PICK), [filtered, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const { pageRows: rows, pager } = usePagedRows(sorted, { id: 'pendingWork', resetKey: JSON.stringify([sort, q, f]) + group.rows.length, defaultSize: 5 });
  return (
    <div className="sect pw-group">
      <Fold
        id={`pending.${grouping}.${group.key}`}
        title={group.heading}
        summary={group.summary}
        right={group.chip ? <span className="chip amber">{group.chip}</span> : undefined}
      >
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
            setF({ status: '', blocking: '', from: '', to: '' });
          }}
        />
        <SortTable
          label={group.heading}
          className="pw-table"
          columns={COLUMNS}
          rows={rows}
          sort={sort}
          onSort={onSort}
          getRowKey={(s) => s.id}
          onRowClick={(s) => navigate(`/coordinator/people/${s.id}`)}
          getRowLabel={(s) => `Open ${s.fullName}`}
        />
        {pager.total > 5 && (
          <div className="lp-foot">
            <ListPager pager={pager} label={`${group.heading} pages`} />
          </div>
        )}
      </Fold>
    </div>
  );
}

export default function PendingWorkPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const grouping = GROUPINGS.some((g) => g.value === searchParams.get('group')) ? searchParams.get('group') : 'type';
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);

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
  const students = useMemo(() => data?.students || [], [data]);
  const dateError = Boolean(filters.from && filters.to && filters.from > filters.to);

  const advisors = useMemo(() => {
    const map = new Map();
    students.forEach((s) => s.assignedAdvisor && map.set(String(s.assignedAdvisor.id), s.assignedAdvisor));
    return [...map.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students]);

  const statusOptions = useMemo(() => (data ? [...new Set([...data.statuses.Advising, ...data.statuses.Normal])] : []), [data]);

  const blockingOptions = useMemo(() => {
    const steps = [...new Set(students.map((s) => s.blockingStep).filter((b) => b && b !== NOTHING_BLOCKS))].sort();
    return [...steps.map((b) => ({ value: b, label: b })), { value: NOTHING_BLOCKS, label: 'Nothing blocks it' }];
  }, [students]);

  const visible = useMemo(() => {
    const text = filters.search.toLowerCase();
    const compact = text.replace(/-/g, '');
    return students.filter((s) => {
      if (
        text &&
        ![s.fullName, s.gucEmail, s.studentId].some((v) => (v || '').toLowerCase().includes(text)) &&
        !(s.studentId || '').replace(/-/g, '').includes(compact)
      )
        return false;
      if (filters.status && s.workflowStatus !== filters.status) return false;
      if (filters.blocking && s.blockingStep !== filters.blocking) return false;
      if (!dateError && filters.from && day(s.lastUpdate) < filters.from) return false;
      if (!dateError && filters.to && day(s.lastUpdate) > filters.to) return false;
      return true;
    });
  }, [students, filters, dateError]);

  const { sort, onSort, sortRows } = useSort('updated', 'desc', ['updated', 'waiting']);
  const counts = useMemo(() => Object.fromEntries((data?.groups?.byRequestType || []).map((g) => [g.type, g])), [data]);
  const cards = CARD_ORDER.map((type) => ({ ...REQUESTS.find((r) => r.type === type), n: Number(counts[type]?.count) || 0 })).filter((c) => c.n > 0);
  const waitingOnYou = CARD_ORDER.reduce((sum, type) => sum + (Number(counts[type]?.count) || 0), 0);

  const groups = useMemo(() => {
    if (!data) return [];
    const summary = (rows, extra = '') => {
      const blocked = rows.filter((s) => s.isBlocked).length;
      return `${plural(rows.length, 'student', 'students')} · ${blocked ? `${blocked} blocked` : 'nothing blocked'}${extra}`;
    };
    const turnChip = (rows) => {
      const n = rows.filter(yours).length;
      return n ? `${n} your turn` : '';
    };
    let list;
    if (grouping === 'request') {
      list = [
        ...REQUESTS.map((r) => {
          const rows = visible.filter((s) => s.pendingRequests.some((p) => p.type === r.type));
          const onYou = CARD_ORDER.includes(r.type);
          return { key: r.type, heading: r.group, rows, summary: summary(rows), chip: onYou && rows.length ? `${rows.length} waiting on you` : '' };
        }),
        { key: 'none', heading: 'No request waiting', rows: visible.filter((s) => s.pendingRequests.length === 0) }
      ].map((g) => ({ ...g, summary: g.summary || summary(g.rows) }));
    } else if (grouping === 'advisor') {
      list = [
        ...advisors.map((a) => ({
          key: String(a.id),
          heading: a.fullName,
          rows: visible.filter((s) => s.studentType === 'Advising' && String(s.assignedAdvisor?.id) === String(a.id))
        })),
        { key: NO_ADVISOR, heading: 'No advisor', rows: visible.filter((s) => s.studentType === 'Advising' && !s.assignedAdvisor) },
        { key: 'normal', heading: 'Normal students (no advisor)', rows: visible.filter((s) => s.studentType === 'Normal'), extra: swapLine(data.groups?.swaps) }
      ].map((g) => ({ ...g, summary: summary(g.rows, g.extra), chip: turnChip(g.rows) }));
    } else {
      list = [
        { key: 'Advising', heading: 'Advising students', rows: visible.filter((s) => s.studentType === 'Advising') },
        { key: 'Normal', heading: 'Normal students', rows: visible.filter((s) => s.studentType === 'Normal'), extra: swapLine(data.groups?.swaps) }
      ].map((g) => ({ ...g, summary: summary(g.rows, g.extra), chip: turnChip(g.rows) }));
    }
    return list.filter((g) => g.rows.length > 0);
  }, [data, grouping, visible, advisors, counts]);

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
      showBack={false}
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
        box={
          ready ? (
            <NextBox>
              {' '}
              {waitingOnYou ? `${plural(waitingOnYou, 'request waits', 'requests wait')} for a coordinator.` : 'nothing waits for a coordinator.'}
            </NextBox>
          ) : undefined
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
          <div className="sect">
            {cards.length > 0 ? (
              <div className="pw-wqs" role="group" aria-label="Requests waiting on you">
                {cards.map((c) => (
                  <Link key={c.type} className="pw-wqc" to={c.to} aria-label={`${c.card}: ${c.n} waiting. Open`}>
                    <small>{c.card}</small>
                    <b>{c.n}</b>
                    <span className="pw-go">Open →</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="why info">
                <i className="ic ic-check" aria-hidden="true" />
                <span>No request waits for a coordinator right now.</span>
              </div>
            )}
          </div>

          {dateError && (
            <p className="err pw-err" role="alert">
              The from date must be on or before the to date.
            </p>
          )}

          <div className="rescap pw-cap" aria-live="polite">
            <span className="pw-lab">Group by</span>
            <QuickViews label="Group by" value={grouping} options={GROUPINGS} onChange={(v) => setParam('group', v === 'type' ? '' : v)} />
            <span className="sp" />
            <b>
              {visible.length === students.length
                ? plural(students.length, 'student', 'students')
                : `${visible.length} of ${plural(students.length, 'student', 'students')}`}
            </b>
            <FoldAll bar={false} min={2} />
          </div>

          {groups.map((group) => (
            <Group key={`${grouping}-${group.key}`} group={group} navigate={navigate} grouping={grouping} sort={sort} onSort={onSort} sortRows={sortRows} statusOptions={statusOptions} blockingOptions={blockingOptions} />
          ))}

          {groups.length === 0 && (
            <div className="emp3">
              <span>{students.length ? 'No student matches.' : 'No students yet.'}</span>
              {students.length > 0 && (
                <button type="button" className="btn sm" onClick={clearFilters}>
                  Clear all
                </button>
              )}
            </div>
          )}
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
