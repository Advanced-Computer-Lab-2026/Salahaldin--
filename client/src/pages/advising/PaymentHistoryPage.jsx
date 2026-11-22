import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WalletTabs, { useWaitingExtraHours } from '../../components/wallet/WalletTabs.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { formatMoney } from '../../utils/extraHours.js';
import { requestNumber } from '../../utils/wallet.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './PaymentHistoryPage.css';

// req 97 (Advising Student): my extra-hours payment and deferred-charge history, "Wallet & extra hours" >
// "Payment history" (/advising/wallet/history). One record per payment attempt or deferred charge, newest first, each
// with its settlement option (Pay Now or Next Installment) and status. Only the signed-in student's own records: the
// server takes the student from the session, never from the address.

const METHODS = { Wallet: 'From my wallet', Gateway: 'By card (payment gateway)', Deferred: 'Added to an installment' };

// What a status means for the student, under its chip.
const MEANING = {
  Pending: 'The payment is still going through.',
  Paid: 'Paid. The hours are on your schedule.',
  Deferred: 'Due with your installment. Nothing charged yet.',
  Failed: 'Not charged. You can try again from the request.',
  Cancelled: 'Taken off your installment by the Coordinator.',
  Refunded: 'Returned to your wallet by the Coordinator.'
};

const COLUMNS = [
  { key: 'date', header: 'Date', width: '180px', render: (r) => (r.createdAt ? formatDateTime(r.createdAt) : '—') },
  {
    key: 'request',
    header: 'Request',
    width: '120px',
    render: (r) =>
      r.requestId ? (
        <Link to={`/advising/extra-hours/${r.requestId}`} aria-label={`Open extra-hours request #${requestNumber(r.requestId)}`}>
          #{requestNumber(r.requestId)}
        </Link>
      ) : (
        '—'
      )
  },
  {
    key: 'option',
    header: 'Settlement option',
    width: 'minmax(0,1.2fr)',
    render: (r) => (
      <>
        {r.settlementOption || '—'}
        <span className="sub">{[METHODS[r.method] || r.method, r.installmentLabel].filter(Boolean).join(' · ')}</span>
      </>
    )
  },
  { key: 'amount', header: 'Amount', width: '120px', render: (r) => formatMoney(r.amount) },
  {
    key: 'reference',
    header: 'Reference',
    width: 'minmax(0,1fr)',
    render: (r) => {
      const reference = r.transactionReference || r.deferredChargeReference;
      if (!reference) return <span className="mut">—</span>;
      return (
        <>
          <span className="ph-ref">{reference}</span>
          <span className="sub">{r.transactionReference ? 'Transaction' : 'Deferred charge'}</span>
        </>
      );
    }
  },
  {
    key: 'status',
    header: 'Status',
    width: 'minmax(0,1.3fr)',
    render: (r) => (
      <>
        <span className={statusChipClass(r.status)}>{r.status}</span>
        <span className="sub">
          {MEANING[r.status] || ''}
          {r.reversedAt ? ` ${formatDateTime(r.reversedAt)}.` : ''}
        </span>
      </>
    )
  }
];

// "4 records · 1 paid · 1 deferred …". No money total: it would add paid, failed and refunded amounts together.
const STATUS_ORDER = ['Pending', 'Paid', 'Deferred', 'Failed', 'Cancelled', 'Refunded'];
function summary(records) {
  const counts = STATUS_ORDER.map((s) => [s, records.filter((r) => r.status === s).length]).filter(([, n]) => n > 0);
  return [`${records.length} ${records.length === 1 ? 'record' : 'records'}`, ...counts.map(([s, n]) => `${n} ${s.toLowerCase()}`)].join(' · ');
}

export default function PaymentHistoryPage() {
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const waiting = useWaitingExtraHours(0);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    extraHoursRequestsApi
      .myHistory({ signal: controller.signal })
      .then((data) => {
        if (!data || !Array.isArray(data.records)) {
          throw new Error('The server sent your payment history in an unexpected format, so it cannot be shown. Tell the team.');
        }
        setList({ status: 'ready', data: data.records, error: '' });
      })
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
      path={['ADVISING_STUDENT', 'WALLET', 'PAYMENT_HISTORY']}
      backTo={openedDirectly ? '/advising/overview' : undefined}
      tip="Every time you paid for extra hours, tried to, or added them to an installment, newest first."
      keybar={[
        { label: 'ROLE', value: 'Advising Student' },
        { label: 'RECORDS', value: ready ? String(records.length) : '–' },
        { label: 'PAID', value: ready ? String(count('Paid')) : '–' },
        { label: 'DEFERRED', value: ready ? String(count('Deferred')) : '–' }
      ]}
    >
      <PageHead title="Payment history" subtitle="Your extra-hours payments and deferred charges, with how you chose to settle each one and its status." />
      <WalletTabs current="history" waiting={waiting} />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load your payment history</b>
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
          <div>Your payment history is not available yet: the server cannot list it yet. Your extra hours and wallet are up to date.</div>
        </div>
      )}

      {list.status !== 'error' && (
        <Window
          title="PAYMENT_HISTORY.DB"
          icon="list"
          bodyClassName="win-b col"
          footer={
            <span className="mut" aria-live="polite">
              {list.status === 'loading' ? 'Loading…' : ready ? summary(records) : 'Not available yet'}
            </span>
          }
        >
          <DataTable
            label="My extra-hours payments and deferred charges"
            className="ph-table"
            columns={COLUMNS}
            rows={records}
            getRowKey={(r) => r.id}
            loading={list.status === 'loading'}
            emptyTitle="No payments yet"
            emptyMessage="When you pay for approved extra hours or add them to an installment, it shows here."
          />
          {ready && records.length === 0 && (
            <div>
              <Link className="btn sm" to="/advising/extra-hours">
                <i className="ic ic-clock" aria-hidden="true" />
                See my extra hours
              </Link>
            </div>
          )}
        </Window>
      )}
    </Shell>
  );
}
