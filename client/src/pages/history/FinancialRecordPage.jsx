import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ReverseChargePanel from '../../components/finance/ReverseChargePanel.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { financialRecordsApi } from '../../services/financialRecordsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import { FINANCE_VIEWERS, METHOD_LABELS, shortId } from '../../utils/financialRecords.js';
import './FinancialRecordsPage.css';

// req 101 (Coordinator, Administrator): one extra-hours financial record, opened with Details from the records list
// (search and filter results). /coordinator/history/finance/:recordId, /admin/history/finance/:recordId
// Shows the record, the extra-hours request it settles, and the wallet movements it caused.
// ?list= holds the list's search and filters, so "Back to the records" returns to the same results.

const WALLET_TYPES = {
  Credit: { label: 'Into the wallet', chip: 'green' },
  Debit: { label: 'Out of the wallet', chip: 'amber' }
};

const WALLET_COLUMNS = [
  { key: 'date', header: 'Date', width: '190px', render: (t) => (t.date ? formatDateTime(t.date) : '—') },
  {
    key: 'type',
    header: 'Movement',
    width: 'minmax(0,1fr)',
    render: (t) => <span className={`chip ${WALLET_TYPES[t.type]?.chip || ''}`.trim()}>{WALLET_TYPES[t.type]?.label || t.type}</span>
  },
  { key: 'amount', header: 'Amount', width: '130px', render: (t) => formatMoney(t.amount) },
  { key: 'balance', header: 'Balance after', width: '140px', render: (t) => (t.balanceAfter == null ? '—' : formatMoney(t.balanceAfter)) }
];

const COURSE_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    render: (c) => (
      <>
        {c.course?.courseCode || '—'}
        <span className="sub">{c.course?.courseName}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '70px', render: (c) => c.hours ?? '—' },
  { key: 'type', header: 'Type', width: '110px', render: (c) => (c.costType === 'Repeated' ? 'Repeated' : c.costType === 'New' ? 'New' : '—') },
  { key: 'cost', header: 'Cost', width: '120px', render: (c) => (Number.isFinite(c.subtotal) ? formatMoney(c.subtotal) : '—') }
];

// The courses with their cost, matched from the itemized cost (same course).
function coursesWithCost(request) {
  const costs = request?.itemizedCost || [];
  return (request?.courses || []).map((c, i) => ({
    ...c,
    key: c._id || `course-${i}`,
    subtotal: costs.find((x) => String(x.course?._id || x.course) === String(c.course?._id || c.course))?.subtotal
  }));
}

function NotFound({ message, backTo }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">Could not open this record</b>
        <span>{message}</span>
        <div>
          <Link className="btn sm" to={backTo}>
            <i className="ic ic-left" aria-hidden="true" />
            Back to the records
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function FinancialRecordPage() {
  const { user } = useAuth();
  const viewer = FINANCE_VIEWERS[getRoleKey(user)] || FINANCE_VIEWERS.coordinator;
  const { recordId } = useParams();
  const [params] = useSearchParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [notice, setNotice] = useState('');

  // req 102: the reply is the record's details again, so the page shows the result without loading it again.
  const reversed = (details) => {
    setNotice('');
    const { removedFromSchedule, ...rest } = details;
    setView({ status: 'ready', data: rest, error: null });
    const who = rest.record.student?.fullName || 'The student';
    const removed = Array.isArray(removedFromSchedule) ? removedFromSchedule.length : 0;
    const courses = removed
      ? ` ${removed} ${removed === 1 ? 'course was' : 'courses were'} taken off the draft schedule.`
      : ' No course had to be taken off the schedule.';
    setToast(
      rest.record.status === 'Refunded'
        ? `Refunded ${formatMoney(rest.record.amount)} to ${who}’s wallet. The extra hours are revoked.${courses}`
        : `Cancelled the ${formatMoney(rest.record.amount)} deferred charge. The extra hours are revoked.${courses}`
    );
  };
  const changed = (message) => {
    setNotice(message);
    setReloadKey((k) => k + 1);
  };

  // Back to the same results: the list's own query, carried in ?list=, on the fixed list path.
  const listQuery = params.get('list') || '';
  const backTo = `${viewer.base}/finance${listQuery ? `?${new URLSearchParams(listQuery).toString()}` : ''}`;

  useEffect(() => {
    const controller = new AbortController();
    // A reload after a refused reversal keeps the page on screen while it refreshes.
    setView((prev) => (prev.status === 'ready' ? prev : { status: 'loading', data: null, error: null }));
    financialRecordsApi
      .detail(recordId, { signal: controller.signal })
      .then((data) => {
        if (!data?.record) throw new Error('The server sent the record in an unexpected format, so it cannot be shown. Tell the team.');
        setView({ status: 'ready', data, error: null });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [recordId, reloadKey]);

  const record = view.data?.record;
  const request = view.data?.request;
  const wallet = view.data?.walletTransactions || [];
  const reference = record && (record.transactionReference || record.deferredChargeReference);
  const missing = view.error && (view.error.status === 404 || view.error.status === 400);

  return (
    <Shell
      path={[viewer.segment, 'HISTORY', 'FINANCIAL_RECORDS', 'RECORD']}
      backTo={backTo}
      tip="One payment attempt or deferred charge, the request it settles, and what it moved in the student's wallet."
      keybar={[
        { label: 'STUDENT', value: record?.student ? [record.student.fullName, record.student.studentId].filter(Boolean).join(' · ') : '–' },
        { label: 'AMOUNT', value: record ? formatMoney(record.amount) : '–' },
        { label: 'STATUS', value: record?.status || '–' }
      ]}
    >
      <PageHead
        title="Financial record"
        subtitle={
          record
            ? [record.student?.fullName || 'Unknown student', record.student?.studentId, formatMoney(record.amount), record.createdAt && formatDateTime(record.createdAt)]
                .filter(Boolean)
                .join(' · ')
            : 'One extra-hours payment attempt or deferred charge.'
        }
      />

      {view.status === 'loading' && (
        <Window title="FINANCIAL_RECORD" icon="coin">
          <p className="px" role="status" style={{ margin: 0 }}>
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {view.status === 'error' &&
        (missing ? (
          <NotFound
            message={view.error.status === 404 ? 'This record no longer exists, or the link is wrong.' : 'This link does not point to a financial record.'}
            backTo={backTo}
          />
        ) : (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 8 }}>
              <b className="px">Could not load the record</b>
              <span>{view.error.message}</span>
              <div>
                <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            </div>
          </div>
        ))}

      {view.status === 'ready' && (
        <>
          {notice && (
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">The record changed while you were reading</b>
                <span>{/[.!?]$/.test(notice) ? notice : `${notice}.`}</span>
                <span>Your refund or cancellation was not applied. The page now shows the record as it is.</span>
              </div>
            </div>
          )}

          <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
            <span className="lbl">Status</span>
            <span className={statusChipClass(record.status)}>{record.status}</span>
            <span className="lbl">Settlement option</span>
            <span className="chip">{record.settlementOption || '—'}</span>
          </div>

          <div className="fin-detail-grid">
            <Window title="RECORD" icon="coin">
              <dl className="dl">
                <dt>Student</dt>
                <dd>
                  {record.student ? [record.student.fullName, record.student.studentId].filter(Boolean).join(' · ') : 'Student no longer exists'}
                  {record.student?.gucEmail && <span className="sub">{record.student.gucEmail}</span>}
                </dd>
                <dt>Amount</dt>
                <dd>{formatMoney(record.amount)}</dd>
                <dt>Settlement option</dt>
                <dd>{record.settlementOption || '—'}</dd>
                <dt>Method</dt>
                <dd>
                  {METHOD_LABELS[record.method] || record.method || '—'}
                  {record.installmentLabel && <span className="sub">{record.installmentLabel}</span>}
                </dd>
                <dt>{record.deferredChargeReference ? 'Deferred-charge reference' : 'Transaction reference'}</dt>
                <dd>{reference ? <span className="fin-ref">{reference}</span> : '—'}</dd>
                <dt>Date</dt>
                <dd>{record.createdAt ? formatDateTime(record.createdAt) : '—'}</dd>
                <dt>Last updated</dt>
                <dd>{record.updatedAt ? formatDateTime(record.updatedAt) : '—'}</dd>
                {record.reversedAt && (
                  <>
                    <dt>{record.status === 'Cancelled' ? 'Cancelled' : 'Refunded'}</dt>
                    <dd>
                      {formatDateTime(record.reversedAt)}
                      {record.reversedBy && <span className="sub">by {record.reversedBy.fullName}</span>}
                    </dd>
                  </>
                )}
              </dl>
            </Window>

            <Window
              title="REQUEST"
              icon="file"
              footer={
                request && viewer.requestTo ? (
                  <>
                    <span className="sp" />
                    <Link className="btn sm" to={viewer.requestTo(request._id)}>
                      <i className="ic ic-file" aria-hidden="true" />
                      Open the request
                    </Link>
                  </>
                ) : undefined
              }
            >
              {request ? (
                <dl className="dl">
                  <dt>Request</dt>
                  <dd>{shortId(request._id)}</dd>
                  <dt>Asked for by</dt>
                  <dd>
                    {request.requestedBy?.fullName || '—'}
                    {request.createdAt && <span className="sub">{formatDateTime(request.createdAt)}</span>}
                  </dd>
                  <dt>Decision</dt>
                  <dd>
                    <span className={statusChipClass(request.coordinatorDecision)}>{request.coordinatorDecision}</span>
                    {request.respondedBy && (
                      <span className="sub">
                        by {request.respondedBy.fullName}
                        {request.respondedAt ? ` · ${formatDateTime(request.respondedAt)}` : ''}
                      </span>
                    )}
                    {request.responseNote && <span className="sub">Note: “{request.responseNote}”</span>}
                  </dd>
                  <dt>Settlement now</dt>
                  <dd>{request.settlementStatus ? <span className={statusChipClass(request.settlementStatus)}>{request.settlementStatus}</span> : 'None yet'}</dd>
                  <dt>Total cost</dt>
                  <dd>{formatMoney(request.totalCost)}</dd>
                </dl>
              ) : (
                <div className="empty">
                  <b className="px">Request not found</b>
                  <br />
                  The extra-hours request this record settles no longer exists.
                </div>
              )}
            </Window>
          </div>

          {/* req 102: refund a paid charge or cancel a deferred one, for an approved request being cancelled. */}
          <ReverseChargePanel record={record} request={request} onReversed={reversed} onChanged={changed} />

          {request && (
            <Window title="COURSES" icon="book" bodyClassName="win-b col">
              <DataTable
                label="Courses in the request"
                className="fin-detail-table"
                columns={COURSE_COLUMNS}
                rows={coursesWithCost(request)}
                getRowKey={(c) => c.key}
                emptyTitle="No courses"
                emptyMessage="The request lists no courses."
              />
            </Window>
          )}

          <Window title="WALLET_MOVEMENTS" icon="coin" bodyClassName="win-b col">
            <DataTable
              label="Wallet movements caused by this record"
              className="fin-detail-table"
              columns={WALLET_COLUMNS}
              rows={wallet}
              getRowKey={(t) => t.id}
              emptyTitle="No wallet movement"
              emptyMessage={
                record.method === 'Wallet'
                  ? 'No wallet movement is linked to this record.'
                  : 'This record did not move money in or out of the student’s wallet.'
              }
            />
          </Window>
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
