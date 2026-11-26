import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Stamp, { STAMP_TONES } from '../../components/paper/Stamp.jsx';
import { LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import DecisionPanel from '../../components/requests/DecisionPanel.jsx';
import WithdrawExtraHoursModal from '../../components/requests/WithdrawExtraHoursModal.jsx';
import ExtraHoursStatusHistory from '../../components/requests/ExtraHoursStatusHistory.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { WITHDRAWABLE, extraHoursState, formatMoney, normalizeExtraHoursDetail, withEstimate } from '../../utils/extraHours.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import './ExtraHoursRequestPage.css';

const VIEWERS = {
  coordinator: {
    path: ['COORDINATOR', 'REQUESTS_INBOX', 'EXTRA_HOURS', 'REQUEST'],
    back: '/coordinator/inbox/extra-hours',
    backLabel: 'Extra-hours requests',
    role: 'Coordinator'
  },
  advisor: { path: ['ADVISOR', 'PLANS_AND_REQUESTS', 'EXTRA_HOURS', 'REQUEST'], back: '/advisor/plans', backLabel: 'Plans & requests', role: 'Advisor' }
};
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const SETTLEMENT_HELP = {
  'Awaiting Payment Choice': 'Waiting for the student to pay now or add the amount to the next installment.',
  Paid: 'Paid, so the hours and courses are active for the student.',
  'Deferred to Next Installment': 'Added to the next installment, so the hours and courses are active for the student.',
  Failed: 'The gateway payment failed. The student can try it again.',
  Cancelled: 'The deferred charge was cancelled and the hours and courses were taken back.',
  Refunded: "The payment was refunded to the student's wallet and the hours and courses were taken back."
};

function settlementHelp(request) {
  if (request.decision === 'Pending') return 'The student chooses to pay now or add it to the next installment after the request is approved.';
  if (request.decision === 'Rejected') return 'Nothing to settle: the request was rejected.';
  if (request.decision === 'Withdrawn') return 'Nothing to settle: the advisor withdrew the request.';
  return SETTLEMENT_HELP[request.status] || 'The student has not settled it yet.';
}

const COST_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1fr)',
    render: (c) => (
      <>
        <span className="nm">{c.code}</span>
        <span className="sub">{c.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '72px', phone: 'line', phonePrefix: 'Hours', render: (c) => c.hours ?? '—' },
  { key: 'type', header: 'Cost type', width: '120px', phone: 'line', render: (c) => c.costType || '—' },
  { key: 'rate', header: 'Per hour', width: '120px', phone: 'line', phonePrefix: 'Per hour', render: (c) => formatMoney(c.rate) },
  { key: 'subtotal', header: 'Subtotal', width: '130px', phone: 'line', phonePrefix: 'Subtotal', render: (c) => formatMoney(c.subtotal) }
];

export default function ExtraHoursRequestPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const isCoordinator = viewer === VIEWERS.coordinator;
  const { requestId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [cameFromApp] = useState(location.key !== 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [notice, setNotice] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => (current.status === 'ready' ? current : { status: 'loading', data: null, error: null }));
    extraHoursRequestsApi
      .get(requestId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data: withEstimate(normalizeExtraHoursDetail(data)), error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [requestId, reloadKey]);

  const request = view.data;
  const student = request?.student;
  const failed = request ? request.checks.filter((check) => !check.passed).length : 0;
  const first = student?.fullName?.split(' ')[0] || 'The student';
  const pending = request?.decision === 'Pending';

  const decide = async (decision, responseNote) => {
    setNotice('');
    try {
      await extraHoursRequestsApi.decide(requestId, { decision, responseNote });
    } catch (err) {
      if (err.status === 409 || err.status === 404) {
        setNotice(err.message);
        setReloadKey((key) => key + 1);
      }
      throw err;
    }
    setReloadKey((key) => key + 1);
    setToast(
      decision === 'Approved'
        ? `Approved. ${first} was notified and can now pay or add ${formatMoney(request.total)} to the next installment.`
        : `Rejected. ${first} and ${request.advisor?.fullName || 'the advisor'} were notified.`
    );
  };

  const advisorState = request ? extraHoursState(request) : null;
  const myId = String(user?.id ?? user?._id ?? '');

  return (
    <Shell
      path={viewer.path}
      backTo={viewer.back}
      onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}
      help={
        isCoordinator
          ? 'Read the checks and the cost, then approve or reject with a note. Approval alone does not activate the hours.'
          : 'Your request as the coordinator sees it. Withdraw it while it is still pending.'
      }
    >
      <PageHead
        title="Extra-hours request"
        chip={!isCoordinator && advisorState ? <span className={statusChipClass(advisorState.label)}>{advisorState.label}</span> : undefined}
        actions={
          !isCoordinator && request ? (
            WITHDRAWABLE(request) ? (
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setWithdrawing(true)}>
                Withdraw…
              </button>
            ) : ['Withdrawn', 'Rejected'].includes(request.decision) && student?.id ? (
              <Link className="btn" to={`/advisor/students/${student.id}/extra-hours/new`}>
                New request →
              </Link>
            ) : undefined
          ) : undefined
        }
        box={!isCoordinator && advisorState ? <NextBox turn={false}>{advisorState.text}</NextBox> : undefined}
        subtitle={
          request
            ? `${student?.fullName || 'Unknown student'} · ${student?.studentId || 'no student ID'} · requested by ${request.advisor?.fullName || 'an unknown advisor'}${
                request.submittedAt ? ` on ${formatDate(request.submittedAt)}` : ''
              }`
            : 'An extra-hours request sent by an advisor.'
        }
      />

      {view.status === 'loading' && <LoadingWindow title="Extra hours request" text="Loading the request" />}
      {view.status === 'error' && (
        <LoadError error={view.error} onRetry={() => setReloadKey((key) => key + 1)} backTo={viewer.back} backLabel={viewer.backLabel} />
      )}

      {view.status === 'ready' && (
        <>
          {!isCoordinator && (
            <div className="cform ehr-copy">
              {STAMP_TONES[request.decision] && <Stamp drop status={request.decision} />}
              <div className="cf-head">
                <b>Extra-hours request</b>
                <span>Advisor&apos;s copy</span>
              </div>
              <div className="cf-row">
                <span className="cf-k">Student</span>
                <span>{[student?.fullName, student?.studentId].filter(Boolean).join(' · ') || 'Unknown student'}</span>
              </div>
              <div className="cf-row">
                <span className="cf-k">Hours requested</span>
                <span>
                  {plural(request.hours, 'hour', 'hours')} · {request.courses.map((c) => c.code).join(', ') || 'no courses'}
                </span>
              </div>
              <div className="cf-row">
                <span className="cf-k">Settlement</span>
                <span>
                  {request.status
                    ? [request.status, request.option].filter(Boolean).join(' · ')
                    : request.decision === 'Pending'
                      ? 'None yet (after approval)'
                      : '—'}
                </span>
              </div>
              {request.note && (
                <div className="cf-row">
                  <span className="cf-k">Coordinator&apos;s note</span>
                  <span className="ehr-text">{request.note}</span>
                </div>
              )}
              <div className="cf-sign">
                <span>
                  <span className="mut">Requested by</span>
                  {request.advisor?.fullName || 'an advisor'}
                  {request.advisor?.id && request.advisor.id === myId ? ' (you)' : ''}
                </span>
                <span>
                  <span className="mut">Date</span>
                  {request.submittedAt ? formatDateTime(request.submittedAt) : '—'}
                </span>
                <span>
                  <span className="mut">Decision</span>
                  {request.decision === 'Pending'
                    ? 'Not decided yet'
                    : request.decision === 'Withdrawn'
                      ? 'None: withdrawn'
                      : `${request.decision}${request.respondedBy?.fullName ? ` by ${request.respondedBy.fullName}` : ''}${request.respondedAt ? ` · ${formatDate(request.respondedAt)}` : ''}`}
                </span>
              </div>
            </div>
          )}

          {isCoordinator ? (
            <>
              <div className="row ehr-chips">
                <span className="lbl">Decision</span>
                <span className={statusChipClass(request.decision)}>{request.decision}</span>
                <span className="lbl">Settlement</span>
                {request.status ? <span className={statusChipClass(request.status)}>{request.status}</span> : <span className="chip">None yet</span>}
              </div>
              <div className="g2 ehr-grid">
                <Window title="Request" icon="file">
                  <dl className="dl">
                    <dt>Student</dt>
                    <dd>{[student?.fullName, student?.studentId].filter(Boolean).join(' · ') || 'Unknown student'}</dd>
                    <dt>Requested by</dt>
                    <dd>
                      {request.advisor?.fullName || 'Unknown advisor'}
                      {request.advisor?.gucEmail && <span className="ehr-sub">{request.advisor.gucEmail}</span>}
                    </dd>
                    <dt>Submitted</dt>
                    <dd>{request.submittedAt ? formatDateTime(request.submittedAt) : '—'}</dd>
                    <dt>Hours requested</dt>
                    <dd>{plural(request.hours, 'credit hour', 'credit hours')}</dd>
                    <dt>Decision</dt>
                    <dd>{request.decision}</dd>
                    <dt>Decided by</dt>
                    <dd>{request.respondedAt ? `${request.respondedBy?.fullName || 'Unknown'} · ${formatDate(request.respondedAt)}` : 'Not decided yet'}</dd>
                    <dt>Response note</dt>
                    <dd className="ehr-text">{request.note || '—'}</dd>
                  </dl>
                </Window>
                <Window
                  title="Eligibility checks"
                  icon="check"
                  footer={
                    <>
                      <span>
                        {plural(request.checks.length, 'check', 'checks')}
                        {request.checks.length > 0 ? ` · ${failed > 0 ? `${failed} failed` : 'all passed'}` : ''}
                      </span>
                      <span className="sp" />
                      <span className="mut">Saved when the advisor sent the request.</span>
                    </>
                  }
                >
                  {request.checks.length === 0 ? (
                    <p className="help ehr-m0">No checks were saved with this request.</p>
                  ) : (
                    <ul className="col ehr-checks">
                      {request.checks.map((check) => (
                        <li key={check.key} className="ehr-check">
                          <span>
                            <span className={`chip ${check.passed ? 'green' : 'red'}`}>{check.passed ? 'Passed' : 'Failed'}</span>
                          </span>
                          <span className="col ehr-rule">
                            <span>{check.rule}</span>
                            {check.detail && <span className="mut">{check.detail}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Window>
              </div>
              <Window
                title="Courses and cost"
                icon="coin"
                footer={
                  <>
                    <span>
                      {plural(request.courses.length, 'course', 'courses')} · {plural(request.hours, 'credit hour', 'credit hours')}
                    </span>
                    <span className="sp" />
                    <span className="mut">Repeated courses are charged at a different rate from new ones.</span>
                  </>
                }
              >
                <div className="col ehr-cost">
                  <div className="col ehr-cost-box">
                    <DataTable
                      label="Requested courses and their cost"
                      className="ehr-table"
                      columns={COST_COLUMNS}
                      rows={request.courses}
                      getRowKey={(c) => c.key}
                      emptyTitle="No courses"
                      emptyMessage="This request has no courses."
                    />
                    <div className="ehr-total">
                      <span className="lbl">{request.estimated ? 'Estimated total' : 'Total'}</span>
                      <b>{formatMoney(request.total)}</b>
                    </div>
                  </div>
                  {request.estimated && (
                    <span className="help">
                      {request.decision === 'Pending'
                        ? 'Estimated from the rules: repeated-course hours EGP 1,000 each, new-course hours EGP 800 each. Approving confirms the itemized cost.'
                        : 'Estimated from the rules; no cost was confirmed because the request was not approved.'}
                    </span>
                  )}
                </div>
              </Window>
              <Window title="Settlement" icon="coin">
                <dl className="dl">
                  <dt>Option</dt>
                  <dd>{request.option || 'Not chosen yet'}</dd>
                  <dt>Status</dt>
                  <dd>{request.status ? <span className={statusChipClass(request.status)}>{request.status}</span> : 'None yet'}</dd>
                </dl>
                <p className="help ehr-help">{settlementHelp(request)}</p>
              </Window>
              <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} />
            </>
          ) : (
            <div className="ehr-split">
              <div className="col ehr-left">
                <Window
                  title="Courses and cost"
                  icon="coin"
                  footer={
                    <>
                      <span>
                        {plural(request.courses.length, 'course', 'courses')} · {plural(request.hours, 'credit hour', 'credit hours')}
                      </span>
                      <span className="sp" />
                      <span className="mut">Repeated courses are charged at a different rate from new ones.</span>
                    </>
                  }
                >
                  <div className="col ehr-cost">
                    <div className="col ehr-cost-box">
                      <DataTable
                        label="Requested courses and their cost"
                        className="ehr-table"
                        columns={COST_COLUMNS}
                        rows={request.courses}
                        getRowKey={(c) => c.key}
                        emptyTitle="No courses"
                        emptyMessage="This request has no courses."
                      />
                      <div className="ehr-total">
                        <span className="lbl">{request.estimated ? 'Estimated total' : 'Total'}</span>
                        <b>{formatMoney(request.total)}</b>
                      </div>
                    </div>
                    {request.estimated && (
                      <span className="help">
                        {request.decision === 'Pending'
                          ? 'Estimated from the rules: repeated-course hours EGP 1,000 each, new-course hours EGP 800 each. Approving confirms the itemized cost.'
                          : 'Estimated from the rules; no cost was confirmed because the request was not approved.'}
                      </span>
                    )}
                  </div>
                </Window>
                <Window
                  title="Eligibility, checked when sent"
                  icon="check"
                  footer={
                    request.checks.length > 0 && (
                      <>
                        <span>
                          {plural(request.checks.length, 'check', 'checks')}
                          {request.checks.length > 0 ? ` · ${failed > 0 ? `${failed} failed` : 'all passed'}` : ''}
                        </span>
                        <span className="sp" />
                        <span className="mut">Saved when the advisor sent the request.</span>
                      </>
                    )
                  }
                >
                  {request.checks.length === 0 ? (
                    <p className="help ehr-m0">No checks were saved with this request.</p>
                  ) : (
                    <ul className="col ehr-checks">
                      {request.checks.map((check) => (
                        <li key={check.key} className="ehr-check">
                          <span>
                            <span className={`chip ${check.passed ? 'green' : 'red'}`}>{check.passed ? 'Passed' : 'Failed'}</span>
                          </span>
                          <span className="col ehr-rule">
                            <span>{check.rule}</span>
                            {check.detail && <span className="mut">{check.detail}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Window>
              </div>
              <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} compact />
            </div>
          )}

          {notice && (
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="col ehr-g6">
                <b className="px">The request changed while you were reading</b>
                <span>{notice}</span>
                <span>Nothing was saved. The page now shows its latest status.</span>
              </div>
            </div>
          )}

          {isCoordinator && pending && (
            <DecisionPanel
              idPrefix="ehr-decision"
              intro={`Approving confirms the eligibility checks and the itemized cost above. It doesn't activate the hours: ${first} settles first.`}
              noteHelp={`Required. ${request.advisor?.fullName || 'The advisor'} and ${first} can read it.`}
              blocked={
                failed > 0
                  ? {
                      Approved: `${plural(failed, 'eligibility check', 'eligibility checks')} failed, so the request breaks the extra-hours rules. Reject it, or ask ${
                        request.advisor?.fullName || 'the advisor'
                      } to withdraw it and send one that fits.`
                    }
                  : {}
              }
              options={[
                {
                  value: 'Rejected',
                  label: 'Reject',
                  tone: 'dan',
                  icon: 'x',
                  consequence: `${first} doesn't get the extra hours, and ${first}'s schedule goes back to the status it had before the request. This cannot be undone.`
                },
                {
                  value: 'Approved',
                  label: 'Approve',
                  tone: 'ok',
                  icon: 'check',
                  consequence: `${first} can then choose to pay ${formatMoney(request.total)} now or add it to the next installment. The ${plural(
                    request.hours,
                    'hour',
                    'hours'
                  )} and the courses become usable only after ${first} settles. This cannot be undone.`
                }
              ]}
              onDecide={decide}
            />
          )}
        </>
      )}

      {withdrawing && request && (
        <WithdrawExtraHoursModal
          request={request}
          onClose={() => setWithdrawing(false)}
          onRefused={() => setReloadKey((key) => key + 1)}
          onDone={(scheduleStatus) => {
            setWithdrawing(false);
            setToast(scheduleStatus ? `Withdrawn. ${first}'s schedule is back to ${scheduleStatus}.` : "Withdrawn. The coordinator won't see it any more.");
            setReloadKey((key) => key + 1);
          }}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
