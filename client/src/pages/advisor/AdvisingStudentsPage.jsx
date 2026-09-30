import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import SortButton from '../../components/ui/SortButton.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { BLOCKER_TONES, splitBlockingStep, statusOrder } from '../../config/advisingWorkflow.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime, formatRelative } from '../../utils/formatDate.js';
import './AdvisingStudentsPage.css';

const COLUMNS = 'minmax(0, 1.3fr) 100px 170px 146px minmax(0, 1.5fr) 150px';

const SORTERS = {
  name: (student) => (student.fullName || '').toLowerCase(),
  advisor: (student) => (student.assignedAdvisor?.fullName || '').toLowerCase(),
  status: (student) => statusOrder(student.workflowStatus),
  updated: (student) => (student.lastUpdate ? new Date(student.lastUpdate).getTime() : 0)
};

const SORT_LABELS = {
  name: 'student name',
  advisor: 'assigned advisor',
  status: 'workflow status',
  updated: 'last update'
};

function describeSort({ key, direction }) {
  if (key === 'updated') return direction === 'desc' ? 'newest first' : 'oldest first';
  if (key === 'status') return direction === 'asc' ? 'earliest step first' : 'latest step first';
  return direction === 'asc' ? 'A to Z' : 'Z to A';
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
  const [error, setError] = useState('');
  const [sort, setSort] = useState({ key: 'updated', direction: 'desc' });
  const [lastLoaded, setLastLoaded] = useState(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async ({ signal, successMessage } = {}) => {
    setStatus('loading');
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
      setError(err.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });
    return () => controller.abort();
  }, [load]);

  const sortedStudents = useMemo(() => {
    const pick = SORTERS[sort.key];
    const factor = sort.direction === 'asc' ? 1 : -1;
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

  const changeSort = (key) =>
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'updated' ? 'desc' : 'asc' }
    );

  const closeToast = useCallback(() => setToast(''), []);

  const isReady = status === 'ready';
  const hasStudents = isReady && students.length > 0;
  const show = (value) => (isReady ? value : '–');

  const header = (
    <div className="th" style={{ gridTemplateColumns: COLUMNS }}>
      <SortButton label="Student" active={sort.key === 'name'} direction={sort.direction} onClick={() => changeSort('name')} />
      <span>Program</span>
      <SortButton label="Assigned advisor" active={sort.key === 'advisor'} direction={sort.direction} onClick={() => changeSort('advisor')} />
      <span>Advising reason</span>
      <SortButton label="Workflow status · blocking step" active={sort.key === 'status'} direction={sort.direction} onClick={() => changeSort('status')} />
      <SortButton label="Last update" active={sort.key === 'updated'} direction={sort.direction} onClick={() => changeSort('updated')} />
    </div>
  );

  const footer = (
    <>
      <span>
        {isReady ? `Showing ${sortedStudents.length} of ${total} advising students` : status === 'loading' ? 'Loading…' : 'Showing 0 advising students'}
      </span>
      <span className="sp" />
      {hasStudents && (
        <span className="mut">
          Sorted by {SORT_LABELS[sort.key]}, {describeSort(sort)}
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
              onClick={() => load({ successMessage: 'List refreshed. Showing the latest workflow statuses.' })}
              disabled={status === 'loading'}
            >
              <i className="ic ic-clock" aria-hidden="true" />
              Refresh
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
          <div className="tbl" style={{ borderWidth: 0 }}>
            {header}
            {sortedStudents.map((student) => {
              const step = splitBlockingStep(student.blockingStep);
              const [emailUser, emailDomain] = splitEmail(student.gucEmail);
              const isMine = Boolean(myId) && student.assignedAdvisor?.id === myId;
              return (
                <div key={student.id} className="tr advising-row" style={{ gridTemplateColumns: COLUMNS }}>
                  <span>
                    <b style={{ fontWeight: 400 }}>{student.fullName}</b>
                    <span className="sub">{student.studentId}</span>
                    <span className="sub">
                      {emailUser}
                      <wbr />
                      {emailDomain}
                    </span>
                  </span>
                  <span>
                    {student.major}
                    <span className="sub">Semester {student.currentSemester}</span>
                  </span>
                  <span className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
                    {student.assignedAdvisor?.fullName || <span className="mut">Not assigned</span>}
                    {isMine && <span className="chip ink">You</span>}
                  </span>
                  <span>{student.advisingReason}</span>
                  <span className="col" style={{ gap: 8, alignItems: 'flex-start' }}>
                    <span className={`${statusChipClass(student.workflowStatus)} advising-status`}>{student.workflowStatus}</span>
                    <span className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                      {step.who && <span className={`chip plain advising-who ${BLOCKER_TONES[step.who]}`}>{step.who}</span>}
                      <span className={`advising-step ${step.who ? '' : 'mut'}`}>{step.action}</span>
                    </span>
                  </span>
                  <span>
                    {student.lastUpdate ? (
                      <>
                        {formatRelative(student.lastUpdate)}
                        <span className="sub">{formatDateTime(student.lastUpdate)}</span>
                      </>
                    ) : (
                      <span className="mut">No activity yet</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}