import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Stamp, { STAMP_TONES } from '../../components/paper/Stamp.jsx';
import { LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { DecidedPane, DecisionPane, Split } from '../../components/requests/Decide.jsx';
import Fold, { FoldAll } from '../../components/paper/Fold.jsx';
import { TillReceipt } from '../../components/paper/Receipt.jsx';
import WithdrawExtraHoursModal from '../../components/requests/WithdrawExtraHoursModal.jsx';
import ExtraHoursStatusHistory from '../../components/requests/ExtraHoursStatusHistory.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { WITHDRAWABLE, extraHoursState, formatMoney, normalizeExtraHoursDetail, withEstimate } from '../../utils/extraHours.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime, formatDay, formatTime } from '../../utils/formatDate.js';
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

const SETTLE_TONE = { Paid: 'g', 'Deferred to Next Installment': 'b', 'Awaiting Payment Choice': 'b', Failed: 'r', Cancelled: 'r', Refunded: 'b' };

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

const egp = (amount) => (Number.isFinite(amount) ? `${amount.toLocaleString('en-US')} EGP` : '—');
const num = (amount) => (Number.isFinite(amount) ? amount.toLocaleString('en-US') : '—');
const stamp = (value) => (value ? `${formatDay(value)}, ${formatTime(value)}` : '—');
const shown = (r) => (r.decision === 'Approved' && r.status ? r.status : r.decision);
const RESULT = { Approved: 'Approved · the student settles next', Rejected: 'The hours are not added', Withdrawn: 'Withdrawn by the advisor' };
const doneText = (r, first) =>
  r.decision === 'Rejected'
    ? 'Rejected. The hours are not added.'
    : r.decision === 'Withdrawn'
      ? 'Withdrawn by the advisor. Nothing to decide.'
      : r.status === 'Paid' || r.status === 'Deferred to Next Installment'
        ? `Approved and settled. ${first}'s hours are active.`
        : `Approved. ${first} chooses how to pay.`;

const RECEIPT_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1.7fr)',
    render: (c) => (
      <>
        <span className="nm">{c.code}</span>
        <span className="sub">{c.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: 'minmax(0, 0.5fr)', align: 'center', render: (c) => c.hours ?? '—' },
  { key: 'costType', header: 'Cost type', width: 'minmax(0, 0.8fr)', align: 'center', render: (c) => c.costType || '—' },
  { key: 'rate', header: 'Per hour', width: 'minmax(90px, 0.7fr)', align: 'right', render: (c) => num(c.rate) },
  { key: 'subtotal', header: 'Subtotal', width: 'minmax(130px, 0.9fr)', align: 'right', render: (c) => num(c.subtotal) }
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
  const settled = request?.decision === 'Approved';
  const history = (
    <Fold id="ehr.history" level="h2" defaultOpen={false} title="Status history" summary="Every step and payment, newest first">
      <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} bare hideNow />
    </Fold>
  );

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
        chip={
          isCoordinator && request ? (
            <span className={statusChipClass(shown(request))}>{shown(request)}</span>
          ) : !isCoordinator && advisorState ? (
            <span className={statusChipClass(advisorState.label)}>{advisorState.label}</span>
          ) : undefined
        }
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
        box={
          isCoordinator && request ? (
            pending ? (
              <NextBox> approve or reject, with a note.</NextBox>
            ) : (
              <NextBox turn={false} icon="check">
                {doneText(request, first)}
              </NextBox>
            )
          ) : !isCoordinator && advisorState ? (
            <NextBox turn={false}>{advisorState.text}</NextBox>
          ) : undefined
        }
        subtitle={
          isCoordinator && request
            ? `${student?.fullName || 'Unknown student'} · ${student?.studentId || 'no student ID'} · from ${request.advisor?.fullName || 'an unknown advisor'} · ${stamp(
                request.submittedAt
              )}`
            : request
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
              <FoldAll />
              <Split apart>
                <section className="win" aria-label="The request">
                  <Fold
                    id="ehr.cost"
                    level="h2"
                    title="Courses and cost"
                    summary={`${plural(request.courses.length, 'course', 'courses')} · ${request.hours} h · ${egp(request.total)}`}
                  >
                    <TillReceipt
                      label="Requested courses and their cost"
                      columns={RECEIPT_COLUMNS}
                      rows={request.courses}
                      total={{ label: request.estimated ? 'Estimated total' : 'Total', hours: request.hours, subtotal: egp(request.total) }}
                    />
                    {request.estimated && (
                      <p className="help ehr-help">
                        {pending
                          ? 'Estimated from the rules: repeated-course hours EGP 1,000 each, new-course hours EGP 800 each. Approving confirms the itemized cost.'
                          : 'Estimated from the rules; no cost was confirmed because the request was not approved.'}
                      </p>
                    )}
                  </Fold>
                  <Fold
                    id="ehr.checks"
                    level="h2"
                    title="Eligibility checks · saved when sent"
                    summary={
                      request.checks.length === 0
                        ? 'None saved'
                        : failed > 0
                          ? `${plural(failed, 'check', 'checks')} failed`
                          : `All ${request.checks.length} checks passed`
                    }
                  >
                    {request.checks.length === 0 ? (
                      <p className="help ehr-m0">No checks were saved with this request.</p>
                    ) : (
                      <ul className="dq-cks">
                        {request.checks.map((check) => (
                          <li key={check.key}>
                            <i className={check.passed ? 'ok' : 'no'} aria-hidden="true">
                              {check.passed ? '✓' : '✕'}
                            </i>
                            <span className="col ehr-rule">
                              <span>
                                <span className="ehr-sr">{check.passed ? 'Passed: ' : 'Failed: '}</span>
                                {check.rule}
                              </span>
                              {check.detail && <span className="mut">{check.detail}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Fold>
                  {settled && history}
                </section>
                <div className="ehr-side">
                  {pending ? (
                    <DecisionPane
                      id="ehr-decision"
                      approveText={`Confirms the checks and the ${egp(request.total)} cost. ${first} then chooses how to pay.`}
                      rejectText={`The hours are not added. ${request.advisor?.fullName || 'The advisor'} is told why.`}
                      approveBlocked={failed > 0 ? `${plural(failed, 'eligibility check', 'eligibility checks')} failed, so it can only be rejected.` : ''}
                      placeholder="Why you approved or rejected. The advisor and student see it."
                      onDecide={decide}
                    />
                  ) : (
                    <DecidedPane
                      receipt={{
                        title: 'Extra-hours decision',
                        number: `No. ${String(request.id).slice(-6).toUpperCase()}`,
                        rows: [
                          ['Hours', `${request.hours} h · ${egp(request.total)}`],
                          ['Result', RESULT[request.decision] || request.decision],
                          ['Decided on', stamp(request.respondedAt)]
                        ],
                        signature: request.respondedBy
                          ? { name: request.respondedBy.fullName, role: request.decision === 'Withdrawn' ? 'Advisor' : 'Coordinator' }
                          : null,
                        stamp: { status: request.decision, text: request.decision.toUpperCase() }
                      }}
                      note={request.note}
                      foot={
                        request.decision === 'Withdrawn'
                          ? 'The advisor withdrew it before a decision.'
                          : `${request.advisor?.fullName || 'The advisor'} and ${first} got an alert with this decision.`
                      }
                    />
                  )}
                  {settled && (
                    <section className="win ehr-more" aria-label="Settlement">
                      <Fold id="ehr.settle" level="h2" title="Settlement" summary={request.option || request.status || 'Not chosen yet'}>
                        <div className={`ehr-settle ${request.status ? '' : 'none'}`.trim()}>
                          <div className="ehr-st-top">
                            <span className="col ehr-st-opt">
                              <span className="lbl">Payment option</span>
                              <b>{request.option || 'Not chosen yet'}</b>
                            </span>
                            {request.status ? (
                              <Stamp status={request.status} tone={SETTLE_TONE[request.status]} className="ehr-st-stamp">
                                {request.status.toUpperCase()}
                              </Stamp>
                            ) : (
                              <span className="mut">No status yet</span>
                            )}
                          </div>
                          <div className="ehr-st-amt">
                            <span className="mut">Amount</span>
                            <b>{egp(request.total)}</b>
                          </div>
                          <p className="help ehr-m0">{settlementHelp(request)}</p>
                        </div>
                      </Fold>
                    </section>
                  )}
                  {!settled && (
                    <section className="win ehr-more" aria-label="Status history">
                      {history}
                    </section>
                  )}
                </div>
              </Split>
            </>
          ) : (
            <section className="ehr-split" aria-label="Request details">
              <div className="col ehr-left">
                <div className="ehr-sec">
                  <div className="shd">
                    <h2>Courses and cost</h2>
                    <span className="mut ehr-cap">
                      {plural(request.courses.length, 'course', 'courses')} · {plural(request.hours, 'credit hour', 'credit hours')}
                    </span>
                  </div>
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
                    <span className="help">
                      {request.estimated
                        ? request.decision === 'Pending'
                          ? 'Estimated from the rules: repeated-course hours EGP 1,000 each, new-course hours EGP 800 each. Approving confirms the itemized cost.'
                          : 'Estimated from the rules; no cost was confirmed because the request was not approved.'
                        : 'Repeated courses are charged at a different rate from new ones.'}
                    </span>
                  </div>
                </div>
                <div className="ehr-sec">
                  <div className="shd">
                    <h2>Eligibility, checked when sent</h2>
                    {request.checks.length > 0 && <span className="mut ehr-cap">{failed > 0 ? `${failed} failed` : 'All passed'}</span>}
                  </div>
                  {request.checks.length === 0 ? (
                    <p className="help ehr-m0">No checks were saved with this request.</p>
                  ) : (
                    <ul className="ehr-cks">
                      {request.checks.map((check) => (
                        <li key={check.key} className={check.passed ? '' : 'no'}>
                          <i aria-hidden="true">{check.passed ? '✓' : '✕'}</i>
                          <span className="col ehr-rule">
                            <span>
                              <span className="ehr-sr">{check.passed ? 'Passed: ' : 'Failed: '}</span>
                              {check.rule}
                            </span>
                            {check.detail && <span className="mut">{check.detail}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {request.checks.length > 0 && <p className="mut ehr-saved">Saved when the advisor sent the request.</p>}
                </div>
              </div>
              <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} compact />
            </section>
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
