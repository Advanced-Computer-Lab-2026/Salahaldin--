import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import Toast from '../../components/ui/Toast.jsx';
import PlansTabs, { usePlansCounts } from '../../components/requests/PlansTabs.jsx';
import WithdrawExtraHoursModal from '../../components/requests/WithdrawExtraHoursModal.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { WITHDRAWABLE, extraHoursState, normalizeExtraHoursList } from '../../utils/extraHours.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';
import './PlansRequestsPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export default function PlansRequestsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [withdrawing, setWithdrawing] = useState(null);
  const [toast, setToast] = useState(location.state?.toast || '');
  const closeToast = useCallback(() => setToast(''), []);
  const tabCounts = usePlansCounts(reloadKey);

  useEffect(() => {
    if (location.state?.toast) navigate(location.pathname, { replace: true, state: null });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    extraHoursRequestsApi
      .list({ signal: controller.signal })
      .then((data) => setView({ status: 'ready', rows: normalizeExtraHoursList(data), error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const pending = view.rows.filter((row) => row.decision === 'Pending').length;
  const open = (row) => `/advisor/plans/extra-hours/${row.id}`;

  const columns = [
    {
      key: 'student',
      header: 'Student',
      width: 'minmax(0, 1fr)',
      render: (r) => (
        <span className="prq-who">
          <Link className="nm prq-open" to={open(r)}>
            {r.student?.fullName || 'Student not found'}
          </Link>
          <span className="sub">{r.student?.studentId || 'No student ID'}</span>
        </span>
      )
    },
    {
      key: 'courses',
      header: 'Courses · hours',
      width: 'minmax(0, 1fr)',
      render: (r) => (
        <span className="prq-who">
          <span>{r.courses.map((course) => course.code).join(', ') || 'No courses'}</span>
          <span className="sub">{plural(r.hours, 'extra hour', 'extra hours')}</span>
        </span>
      )
    },
    {
      key: 'submitted',
      header: 'Submitted',
      width: '120px',
      render: (r) =>
        r.submittedAt ? (
          <span className="prq-who prq-day">
            {formatDay(r.submittedAt)}
            <span className="sub">{formatTime(r.submittedAt)}</span>
          </span>
        ) : (
          <span className="mut">—</span>
        )
    },
    {
      key: 'state',
      header: 'Status · what happens next',
      width: 'minmax(0, 1.7fr)',
      render: (r) => {
        const state = extraHoursState(r);
        return (
          <span className="prq-state">
            <span className={statusChipClass(state.label)}>{state.label}</span>
            <span className="prq-next">{state.text}</span>
          </span>
        );
      }
    },
    {
      key: 'act',
      header: '',
      width: '130px',
      render: (r) =>
        WITHDRAWABLE(r) ? (
          <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => setWithdrawing(r)}>
            Withdraw…
          </button>
        ) : null
    }
  ];

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'EXTRA_HOURS']}
      help="Every extra-hours request you sent. Withdraw one while the coordinator hasn't decided."
    >
      <PageHead
        title="Plans & requests"
        subtitle="Extra hours you asked for, and slot changes your students asked for"
        tabs={<PlansTabs current="extraHours" counts={{ extraHours: pending, slotChanges: tabCounts.slotChanges, plans: tabCounts.plans }} />}
      />

      <Window label="Your extra-hours requests" bodyClassName={null}>
        {view.status === 'loading' && (
          <div className="win-b prq-wait" role="status">
            <p className="px prq-load">
              Loading
              <span className="cur" />
            </p>
          </div>
        )}
        {view.status === 'error' && (
          <div className="win-b prq-wait prq-fail">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col">
                <b className="px">Could not load your requests</b>
                <span>{view.error}</span>
              </div>
            </div>
            <button type="button" className="btn" onClick={() => setReloadKey((key) => key + 1)}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
        {ready && (
          <>
            {view.rows.length > 0 && (
              <ResultCaption
                shown={view.rows.length}
                noun={view.rows.length === 1 ? 'request' : 'requests'}
                extra={pending > 0 ? `${pending} waiting for the coordinator` : undefined}
              />
            )}
            <DataTable
              label="Your extra-hours requests"
              className="prq-table"
              columns={columns}
              rows={view.rows}
              getRowKey={(row) => row.id}
              onRowPick={(row) => navigate(open(row))}
              pickOpens
              loading={view.status === 'refreshing'}
              emptyTitle="No requests yet"
              emptyMessage="Request extra hours from a student's Schedule tab, on a course that needs extra hours."
            />
          </>
        )}
      </Window>

      {withdrawing && (
        <WithdrawExtraHoursModal
          request={withdrawing}
          onClose={() => setWithdrawing(null)}
          onRefused={() => setReloadKey((key) => key + 1)}
          onDone={(scheduleStatus) => {
            const name = withdrawing.student?.fullName?.split(' ')[0] || 'The student';
            setWithdrawing(null);
            setToast(scheduleStatus ? `Request withdrawn. ${name}'s schedule is back to ${scheduleStatus}.` : 'Request withdrawn.');
            setReloadKey((key) => key + 1);
          }}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
