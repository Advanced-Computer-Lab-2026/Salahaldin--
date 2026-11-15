import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { financialRecordsApi } from '../../services/financialRecordsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import './FinancialRecordsPage.css';

// req 98 (Coordinator, Administrator): the extra-hours financial records, "History & finance" > "Financial records".
//   /coordinator/history/finance, /admin/history/finance
// Each record: the student, the request, the amount, the settlement option, the transaction or deferred-charge
// reference, the relevant date and the status. One record per payment attempt or deferred charge, newest first.

const VIEWERS = {
  coordinator: {
    segment: 'COORDINATOR',
    base: '/coordinator/history',
    // Only the Coordinator has a page for one extra-hours request (the Requests inbox).
    requestTo: (id) => `/coordinator/inbox/extra-hours/${id}`
  },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/history', requestTo: null }
};

// A request has no number of its own: the end of its id is enough to tell two apart in the list.
const shortId = (id) => (id ? `#${String(id).slice(-6).toUpperCase()}` : '—');

const METHOD_LABELS = { Wallet: 'Wallet', Gateway: 'Card (payment gateway)', Deferred: 'Added to an installment' };

function columns(requestTo) {
  return [
    {
      key: 'student',
      header: 'Student',
      width: 'minmax(0,1.2fr)',
      render: (r) =>
        r.student ? (
          <>
            {r.student.studentId || '—'}
            <span className="sub">{r.student.fullName}</span>
          </>
        ) : (
          <span className="mut">Student no longer exists</span>
        )
    },
    {
      key: 'request',
      header: 'Request',
      width: '130px',
      render: (r) =>
        r.requestId && requestTo ? (
          <Link to={requestTo(r.requestId)} aria-label={`Open extra-hours request ${shortId(r.requestId)}`}>
            {shortId(r.requestId)}
          </Link>
        ) : (
          shortId(r.requestId)
        )
    },
    { key: 'amount', header: 'Amount', width: '120px', render: (r) => formatMoney(r.amount) },
    {
      key: 'option',
      header: 'Settlement',
      width: 'minmax(0,1.1fr)',
      render: (r) => (
        <>
          {r.settlementOption || '—'}
          <span className="sub">{[METHOD_LABELS[r.method] || r.method, r.installmentLabel].filter(Boolean).join(' · ')}</span>
        </>
      )
    },
    {
      key: 'reference',
      header: 'Reference',
      width: 'minmax(0,1fr)',
      render: (r) => {
        const reference = r.transactionReference || r.deferredChargeReference;
        if (!reference) return <span className="mut">—</span>;
        return (
          <>
            <span className="fin-ref">{reference}</span>
            <span className="sub">{r.transactionReference ? 'Transaction' : 'Deferred charge'}</span>
          </>
        );
      }
    },
    {
      key: 'date',
      header: 'Date',
      width: '190px',
      // The record's date (when the payment or charge was made, also what the date filter uses); a reversal adds its own.
      render: (r) => (
        <>
          {r.createdAt ? formatDateTime(r.createdAt) : '—'}
          {r.reversedAt && <span className="sub">{r.status === 'Cancelled' ? 'Cancelled' : 'Refunded'} {formatDateTime(r.reversedAt)}</span>}
        </>
      )
    },
    { key: 'status', header: 'Status', width: '120px', render: (r) => <span className={statusChipClass(r.status)}>{r.status}</span> }
  ];
}

// "6 records · 1 paid · 2 refunded …", in a fixed order. No grand total of the amounts: it would add paid, failed and
// cancelled attempts into a number that means nothing.
const STATUS_ORDER = ['Pending', 'Paid', 'Deferred', 'Failed', 'Cancelled', 'Refunded'];
function summary(records) {
  const counts = STATUS_ORDER.map((status) => [status, records.filter((r) => r.status === status).length]).filter(([, n]) => n > 0);
  const total = `${records.length} ${records.length === 1 ? 'record' : 'records'}`;
  return [total, ...counts.map(([status, n]) => `${n} ${status.toLowerCase()}`)].join(' · ');
}

export default function FinancialRecordsPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    financialRecordsApi
      .list({ signal: controller.signal })
      .then((records) => setList({ status: 'ready', data: records, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const records = list.data;
  const ready = list.status === 'ready';
  const count = (status) => records.filter((r) => r.status === status).length;

  return (
    <Shell
      path={[viewer.segment, 'HISTORY', 'FINANCIAL_RECORDS']}
      tip="Every extra-hours payment attempt and deferred charge, newest first. A retried payment shows each attempt."
      keybar={[
        { label: 'RECORDS', value: ready ? `${records.length}` : '–' },
        { label: 'PAID', value: ready ? `${count('Paid')}` : '–' },
        { label: 'DEFERRED', value: ready ? `${count('Deferred')}` : '–' }
      ]}
    >
      <PageHead title="History & finance" subtitle="The extra-hours payments, deferred charges, refunds and cancellations of every advising student." />
      <HistoryTabs base={viewer.base} current="finance" />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the financial records</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {list.status === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div>The financial records are not available yet: the server cannot list them yet. They will appear here once it can.</div>
        </div>
      )}

      {list.status !== 'error' && (
        <Window
          title="FINANCIAL_RECORDS.DB"
          icon="coin"
          bodyClassName="win-b col"
          footer={
            <span className="mut" aria-live="polite">
              {list.status === 'loading' ? 'Loading…' : ready ? summary(records) : 'Not available yet'}
            </span>
          }
        >
          <DataTable
            label="Extra-hours financial records"
            className="fin-table"
            columns={columns(viewer.requestTo)}
            rows={records}
            getRowKey={(r) => r.id}
            loading={list.status === 'loading'}
            emptyTitle="No records yet"
            emptyMessage={
              list.status === 'unavailable'
                ? 'Nothing to show until the server can list the records.'
                : 'A record appears here when an advising student pays for extra hours or adds them to an installment.'
            }
          />
        </Window>
      )}
    </Shell>
  );
}
