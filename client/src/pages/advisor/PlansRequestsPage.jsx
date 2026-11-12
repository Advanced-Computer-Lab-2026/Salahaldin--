import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WithdrawExtraHoursModal from '../../components/requests/WithdrawExtraHoursModal.jsx';
import { dateCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { WITHDRAWABLE, normalizeExtraHoursList } from '../../utils/extraHours.js';
import { formatTime } from '../../utils/formatDate.js';
import './PlansRequestsPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export default function PlansRequestsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useState({ status: 'loading', rows: [], error: '', loadedAt: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [withdrawing, setWithdrawing] = useState(null);
  const [toast, setToast] = useState(location.state?.toast || '');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    if (location.state?.toast) navigate(location.pathname, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
  }, [reloadKey]);

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const pending = view.rows.filter((row) => row.decision === 'Pending').length;

  const columns = [
    { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (r) => studentCell(r.student) },
    {
      key: 'courses',
      header: 'Courses',
      width: 'minmax(0, 0.8fr)',
      render: (r) => (
        <span className="row prq-tags">
          {r.courses.map((course) => (
            <span key={course.key} className="tag">
              {course.code}
            </span>
          ))}
        </span>
      )
    },
    { key: 'hours', header: 'Hours', width: '64px', render: (r) => r.hours },
    { key: 'submitted', header: 'Submitted', width: '120px', render: (r) => dateCell(r.submittedAt) },
    { key: 'decision', header: 'Decision', width: '130px', render: (r) => statusCell(r.decision) },
    {
      key: 'settlement',
      header: 'Settlement',
      width: '330px',
      render: (r) =>
        r.status ? (
          <span className="prq-set">
            {statusCell(r.status)}
            <span className="sub">{r.option || 'Not chosen yet'}</span>
          </span>
        ) : (
          <span className="mut">—</span>
        )
    },
    {
      key: 'actions',
      header: '',
      width: '230px',
      render: (r) => (
        <span className="row prq-actions">
          <button type="button" className="btn sm" onClick={() => navigate(`/advisor/plans/extra-hours/${r.id}`)}>
            Open
          </button>
          {WITHDRAWABLE(r) && (
            <button type="button" className="btn sm dan" onClick={() => setWithdrawing(r)}>
              <i className="ic ic-x" aria-hidden="true" />
              Withdraw
            </button>
          )}
        </span>
      )
    }
  ];

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'EXTRA_HOURS']}
      navCounts={{ '/advisor/plans': pending }}
      tip="Every extra-hours request you sent. Withdraw one while the coordinator hasn't decided."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'WAITING', value: ready ? `${pending} pending` : '–' }
      ]}
    >
      <PageHead title="Plans & requests" subtitle="Requests you sent for your advising students." />
      <nav className="tabs prq-tabs" aria-label="Request type">
        <span className="tab on" aria-current="page">
          <i className="ic ic-clock" aria-hidden="true" />
          Extra hours
          {pending > 0 && (
            <span className="n" aria-label={`${pending} pending`}>
              {pending}
            </span>
          )}
        </span>
      </nav>

      <Window
        title="MY_EXTRA_HOURS_REQUESTS.DB"
        icon="list"
        bodyClassName={null}
        footer={
          <>
            <span aria-live="polite">
              {view.status === 'loading' || view.status === 'refreshing'
                ? 'Loading…'
                : ready
                  ? `Showing ${plural(view.rows.length, 'request', 'requests')} · ${pending} pending`
                  : 'Showing 0 requests'}
            </span>
            <span className="sp" />
            {ready && view.rows.length > 0 && <span className="mut">Newest first</span>}
            {view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
            <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)} disabled={!ready && view.status !== 'error'}>
              <i className="ic ic-clock" aria-hidden="true" />
              Refresh
            </button>
          </>
        }
      >
        {view.status === 'loading' && (
          <div className="win-b col prq-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        )}
        {view.status === 'error' && (
          <div className="win-b col prq-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load your requests</b>
                <span>{view.error}</span>
              </div>
            </div>
            <button type="button" className="btn pri" onClick={() => setReloadKey((key) => key + 1)}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
        {ready && (
          <div className="win-b prq-body">
            <DataTable
              label="Your extra-hours requests"
              className="prq-table"
              columns={columns}
              rows={view.rows}
              getRowKey={(row) => row.id}
              loading={view.status === 'refreshing'}
              emptyTitle="No requests yet"
              emptyMessage="Request extra hours from a student's schedule builder, on a course marked Needs extra hours."
            />
          </div>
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
            setToast(
              scheduleStatus
                ? `Withdrawn. ${name}'s schedule is back to ${scheduleStatus}.`
                : `Withdrawn. The coordinator won't see it any more.`
            );
            setReloadKey((key) => key + 1);
          }}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
