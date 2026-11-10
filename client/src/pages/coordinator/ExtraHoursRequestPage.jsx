import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { formatMoney, normalizeExtraHoursList } from '../../utils/extraHours.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import './ExtraHoursRequestPage.css';

const BACK = '/coordinator/inbox/extra-hours';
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
        <b style={{ fontWeight: 400 }}>{c.code}</b>
        <span className="sub">{c.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '90px', render: (c) => c.hours ?? '—' },
  { key: 'type', header: 'Cost type', width: '160px', render: (c) => c.costType || '—' },
  { key: 'rate', header: 'Price per hour', width: '170px', render: (c) => formatMoney(c.rate) },
  { key: 'subtotal', header: 'Subtotal', width: '170px', render: (c) => formatMoney(c.subtotal) }
];

export default function ExtraHoursRequestPage() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [cameFromApp] = useState(location.key !== 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: null });
    extraHoursRequestsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const found = normalizeExtraHoursList(data).find((item) => item.id === requestId);
        if (found) setView({ status: 'ready', data: found, error: null });
        else setView({ status: 'error', data: null, error: { status: 404, message: 'Not found' } });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [requestId, reloadKey]);

  const request = view.data;
  const student = request?.student;
  const failed = request ? request.checks.filter((check) => !check.passed).length : 0;

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXTRA_HOURS', 'REQUEST']}
      backTo={BACK}
      onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}
      tip="Everything the advisor sent, the checks saved with it and, once approved, the cost and how the student settles it."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'STUDENT', value: student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        { label: 'DECISION', value: request ? request.decision : '–' }
      ]}
    >
      <PageHead
        title="Extra-hours request"
        subtitle={
          request
            ? `${student?.fullName || 'Unknown student'} · ${student?.studentId || 'no student ID'} · requested by ${request.advisor?.fullName || 'an unknown advisor'}${
                request.submittedAt ? ` on ${formatDate(request.submittedAt)}` : ''
              }`
            : 'An extra-hours request sent by an advisor.'
        }
      />

      {view.status === 'loading' && <LoadingWindow title="EXTRA_HOURS_REQUEST.DB" text="Loading the request" />}
      {view.status === 'error' && <LoadError error={view.error} onRetry={() => setReloadKey((key) => key + 1)} backTo={BACK} backLabel="Extra-hours requests" />}

      {view.status === 'ready' && (
        <>
          <div className="row ehr-chips">
            <span className="lbl">Decision</span>
            <span className={statusChipClass(request.decision)}>{request.decision}</span>
            <span className="lbl">Settlement</span>
            {request.status ? <span className={statusChipClass(request.status)}>{request.status}</span> : <span className="chip">None yet</span>}
          </div>

          <div className="g2 ehr-grid">
            <Window title="REQUEST" icon="file">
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
                <dd>
                  {request.respondedAt
                    ? `${request.respondedBy?.fullName || 'Unknown'} · ${formatDate(request.respondedAt)}`
                    : 'Not decided yet'}
                </dd>
                <dt>Response note</dt>
                <dd className="ehr-text">{request.note || '—'}</dd>
              </dl>
            </Window>

            <Window
              title="ELIGIBILITY_CHECKS"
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
                <p className="help" style={{ margin: 0 }}>
                  No checks were saved with this request.
                </p>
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
            title="COURSES_AND_COST"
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
                  <span className="lbl">Total</span>
                  <b>{formatMoney(request.total)}</b>
                </div>
              </div>
              {!request.priced && <span className="help">The price per hour and the total are set when a coordinator approves the request.</span>}
            </div>
          </Window>

          <Window title="SETTLEMENT" icon="coin">
            <dl className="dl">
              <dt>Option</dt>
              <dd>{request.option || 'Not chosen yet'}</dd>
              <dt>Status</dt>
              <dd>{request.status ? <span className={statusChipClass(request.status)}>{request.status}</span> : 'None yet'}</dd>
            </dl>
            <p className="help ehr-help">{settlementHelp(request)}</p>
          </Window>
        </>
      )}
    </Shell>
  );
}
