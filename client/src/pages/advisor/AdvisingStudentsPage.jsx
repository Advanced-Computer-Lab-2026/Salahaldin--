import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { BLOCKER_TONES, splitBlockingStep, statusOrder } from '../../config/advisingWorkflow.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';
import './AdvisingStudentsPage.css';

const SORTERS = {
  fullName: (student) => (student.fullName || '').toLowerCase(),
  advisor: (student) => (student.assignedAdvisor?.fullName || '').toLowerCase(),
  workflowStatus: (student) => statusOrder(student.workflowStatus),
  lastUpdate: (student) => (student.lastUpdate ? new Date(student.lastUpdate).getTime() : 0)
};

const SORT_LABELS = {
  fullName: 'student name',
  advisor: 'assigned advisor',
  workflowStatus: 'workflow status',
  lastUpdate: 'last update'
};

function describeSort({ sortBy, sortDir }) {
  if (sortBy === 'lastUpdate') return sortDir === 'desc' ? 'newest first' : 'oldest first';
  if (sortBy === 'workflowStatus') return sortDir === 'asc' ? 'earliest step first' : 'latest step first';
  return sortDir === 'asc' ? 'A to Z' : 'Z to A';
}

function splitEmail(email = '') {
  const at = email.indexOf('@');
  return at < 0 ? [email, ''] : [email.slice(0, at), email.slice(at)];
}

export default function AdvisingStudentsPage() {
  const { user } = useAuth();
  const myId = user?.id ?? user?._id;
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [sort, setSort] = useState({ sortBy: 'lastUpdate', sortDir: 'desc' });
  const [lastLoaded, setLastLoaded] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async ({ signal, successMessage, keepRows = false } = {}) => {
    if (keepRows) setRefreshing(true);
    else setStatus('loading');
    setError('');
    try {
      const result = await fetchAdvisingStudents({ signal });
      setStudents(result.students);
      setTotal(result.total);
      setLastLoaded(new Date());
      setStatus('ready');
      if (successMessage) setToast(successMessage);
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (keepRows) {
        setToast('');
        setError(err.message);
      } else {
        setError(err.message);
        setStatus('error');
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

  const sortedStudents = useMemo(() => {
    const pick = SORTERS[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return [...students].sort((a, b) => {
      const first = pick(a);
      const second = pick(b);
      if (first > second) return factor;
      if (first < second) return -factor;
      return 0;
    });
  }, [students, sort]);

  const counts = useMemo(
    () => ({
      total,
      mine: students.filter((student) => myId && student.assignedAdvisor?.id === myId).length,
      waitingOnAdvisor: students.filter((student) => splitBlockingStep(student.blockingStep).who === 'Advisor').length,
      processed: students.filter((student) => student.workflowStatus === 'Processed').length
    }),
    [students, total, myId]
  );

  const changeSort = (field) =>
    setSort((current) =>
      current.sortBy === field
        ? { sortBy: field, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' }
        : { sortBy: field, sortDir: field === 'lastUpdate' ? 'desc' : 'asc' }
    );

  const closeToast = useCallback(() => setToast(''), []);

  const columns = useMemo(
    () => [
      {
        key: 'student',
        header: 'Student',
        width: 'minmax(0, 1.3fr)',
        sortKey: 'fullName',
        render: (student) => {
          const [emailUser, emailDomain] = splitEmail(student.gucEmail);
          return (
            <>
              <b style={{ fontWeight: 400 }}>{student.fullName}</b>
              <span className="sub">{student.studentId}</span>
              <span className="sub">
                {emailUser}
                <wbr />
                {emailDomain}
              </span>
            </>
          );
        }
      },
      {
        key: 'program',
        header: 'Program',
        width: '100px',
        render: (student) => (
          <>
            {student.major}
            <span className="sub">Semester {student.currentSemester}</span>
          </>
        )
      },
      {
        key: 'advisor',
        header: 'Assigned advisor',
        width: '170px',
        sortKey: 'advisor',
        render: (student) => (
          <span className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
            {student.assignedAdvisor?.fullName || <span className="mut">Not assigned</span>}
            {Boolean(myId) && student.assignedAdvisor?.id === myId && <span className="chip ink">You</span>}
          </span>
        )
      },
      { key: 'advisingReason', header: 'Advising reason', width: '146px' },
      {
        key: 'workflow',
        header: 'Workflow status · blocking step',
        width: 'minmax(0, 1.5fr)',
        sortKey: 'workflowStatus',
        render: (student) => {
          const step = splitBlockingStep(student.blockingStep);
          return (
            <span className="col" style={{ gap: 8, alignItems: 'flex-start' }}>
              <span className={`${statusChipClass(student.workflowStatus)} advising-status`}>{student.workflowStatus}</span>
              <span className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                {step.who && <span className={`chip plain advising-who ${BLOCKER_TONES[step.who]}`}>{step.who}</span>}
                <span className={`advising-step ${step.who ? '' : 'mut'}`}>{step.action}</span>
              </span>
            </span>
          );
        }
      },
      {
        key: 'lastUpdate',
        header: 'Last update',
        width: '150px',
        sortKey: 'lastUpdate',
        render: (student) =>
          student.lastUpdate ? (
            <>
              {formatRelative(student.lastUpdate)}
              <span className="sub">{formatDateTime(student.lastUpdate)}</span>
            </>
          ) : (
            <span className="mut">No activity yet</span>
          )
      }
    ],
    [myId]
  );

  const isReady = status === 'ready';
  const hasStudents = isReady && students.length > 0;
  const show = (value) => (isReady ? value : '–');

  const footer = (
    <>
      <span>
        {isReady ? `Showing ${sortedStudents.length} of ${total} advising students` : status === 'loading' ? 'Loading…' : 'Showing 0 advising students'}
      </span>
      <span className="sp" />
      {hasStudents && (
        <span className="mut">
          Sorted by {SORT_LABELS[sort.sortBy]}, {describeSort(sort)}
        </span>
      )}
    </>
  );

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS']}
      showBack={false}
      tip="Rows marked YOU are your assigned students. You can still view everyone else's."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'MY STUDENTS', value: show(counts.mine) }
      ]}
    >
      <PageHead
        title="Advising students"
        subtitle="Every advising student this term, including students assigned to other advisors."
        actions={
          <>
            {lastLoaded && <span className="help">Last refreshed {formatRelative(lastLoaded).toLowerCase()}</span>}
            <button
              type="button"
              className="btn"
              onClick={() =>
                isReady
                  ? load({ keepRows: true, successMessage: 'List refreshed. Showing the latest workflow statuses.' })
                  : load({ successMessage: 'Advising students loaded.' })
              }
              disabled={status === 'loading' || refreshing}
            >
              <i className="ic ic-clock" aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </>
        }
      />

      <div className="g4">
        <div className="kpi">
          <span>Advising students</span>
          <b>{show(counts.total)}</b>
          <small>This term</small>
        </div>
        <div className="kpi">
          <span>Assigned to you</span>
          <b>{show(counts.mine)}</b>
          <small>{user?.fullName}</small>
        </div>
        <div className="kpi">
          <span>Waiting on an advisor</span>
          <b>{show(counts.waitingOnAdvisor)}</b>
          <small>Blocking step is an advisor action</small>
        </div>
        <div className="kpi">
          <span>Processed</span>
          <b>{show(counts.processed)}</b>
          <small>Schedule is final</small>
        </div>
      </div>

      {isReady && error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">Could not refresh the list</b>
            <span>{error} The list below is from {formatRelative(lastLoaded).toLowerCase()}.</span>
          </div>
        </div>
      )}

      <Window title="ADVISING_STUDENTS.DB" icon="list" bodyClassName={null} footer={footer}>
        {status === 'loading' && (
          <div className="win-b col advising-state" style={{ alignItems: 'center' }} role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading advising students
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
            <span className="mut">Reading this term's advising records.</span>
          </div>
        )}

        {status === 'error' && (
          <div className="win-b col advising-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load advising students</b>
                <span>{error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={() => load({ successMessage: 'Advising students loaded.' })}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}

        {isReady && students.length === 0 && (
          <div className="win-b col advising-state" style={{ alignItems: 'center', textAlign: 'center' }}>
            <Floppy size={96} />
            <b className="px" style={{ fontSize: 13 }}>No advising students yet</b>
            <span style={{ maxWidth: 520 }}>
              No students are marked as advising students this term. Once the coordinator assigns them, they will appear here.
            </span>
          </div>
        )}

        {hasStudents && (
          <DataTable
            label="Advising students"
            className="advising-table"
            columns={columns}
            rows={sortedStudents}
            getRowKey={(student) => student.id}
            sort={sort}
            onSort={changeSort}
            loading={refreshing}
          />
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}