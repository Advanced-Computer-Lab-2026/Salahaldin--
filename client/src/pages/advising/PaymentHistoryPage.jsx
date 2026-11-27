import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { fuzzyMatch } from '../../utils/s3search.js';
import WalletTabs, { useWaitingExtraHours } from '../../components/wallet/WalletTabs.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { formatMoney } from '../../utils/extraHours.js';
import { requestNumber } from '../../utils/wallet.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './PaymentHistoryPage.css';

const METHODS = { Wallet: 'From my wallet', Gateway: 'By card (payment gateway)', Deferred: 'Added to an installment' };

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

const STATUS_ORDER = ['Pending', 'Paid', 'Deferred', 'Failed', 'Cancelled', 'Refunded'];
const SORT_KEYS = { date: 'date', request: 'request', option: 'option', amount: 'amount', reference: 'reference', status: 'status' };
const PICK = {
  date: (r) => r.createdAt || '',
  request: (r) => (r.requestId ? requestNumber(r.requestId) : ''),
  option: (r) => (r.settlementOption || '').toLowerCase(),
  amount: (r) => Number(r.amount) || 0,
  reference: (r) => r.transactionReference || r.deferredChargeReference || '',
  status: (r) => STATUS_ORDER.indexOf(r.status)
};
const SORT_COLUMNS = COLUMNS.map((c) => ({ ...c, sortKey: SORT_KEYS[c.key] }));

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
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const { sort, onSort, sortRows } = useSort('date', 'desc', ['date', 'amount']);
  const base = records.filter(
    (r) => (!q.trim() || fuzzyMatch(q, [r.settlementOption, r.transactionReference, r.deferredChargeReference, r.requestId && requestNumber(r.requestId)].filter(Boolean).join(' '))) && (!method || r.method === method)
  );
  const shown = sortRows(
    base.filter((r) => !status || r.status === status),
    PICK
  );
  const { pageRows, pager } = usePagedRows(shown, { id: 'paymentHistory', resetKey: JSON.stringify([q, status, method, sort]) });

  return (
    <Shell
      path={['ADVISING_STUDENT', 'WALLET', 'PAYMENT_HISTORY']}
      backTo={openedDirectly ? '/advising/schedule' : undefined}
      help="Every time you paid for extra hours, tried to, or added them to an installment, newest first."
    >
      <PageHead
        title="Wallet & extra hours"
        subtitle="Every extra-hours payment and deferred charge, newest first"
        subInline
        tabs={<WalletTabs current="history" waiting={waiting} />}
      />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your payment history</b>
            <span>{cleanMessage(list.error)}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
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
        <section className="win s3" aria-label="Payment history">
          {ready && records.length > 0 && (
            <DefsToolbar
              search={{ label: 'Search payments', placeholder: 'Request #, option or reference', value: q, onChange: setQ }}
              filters={[
                {
                  key: 'method',
                  label: 'Paid by',
                  value: method,
                  options: Object.keys(METHODS)
                    .filter((m) => records.some((r) => r.method === m))
                    .map((m) => ({ value: m, label: METHODS[m] })),
                  onChange: setMethod
                }
              ]}
              views={{
                label: 'Show',
                value: status,
                options: [
                  { value: '', label: 'All', count: base.length },
                  ...STATUS_ORDER.filter((s) => records.some((r) => r.status === s)).map((s) => ({ value: s, label: s, count: base.filter((r) => r.status === s).length }))
                ],
                onChange: setStatus
              }}
              onClearAll={() => {
                setQ('');
                setMethod('');
              }}
            />
          )}
          {!(ready && records.length === 0) && (
          <div className="rescap" aria-live="polite">
            <b>{list.status === 'loading' ? 'Loading…' : ready ? `${shown.length} of ${records.length} ${records.length === 1 ? 'record' : 'records'}` : 'Not available yet'}</b>
          </div>
          )}
          <SortTable
            label="My extra-hours payments and deferred charges"
            className="ph-table"
            columns={SORT_COLUMNS}
            sort={sort}
            onSort={onSort}
            rows={pageRows}
            getRowKey={(r) => r.id}
            loading={list.status === 'loading'}
            emptyFloppy
            emptyTitle={records.length ? 'No matches' : 'No payments yet'}
            emptyMessage={records.length ? 'No payment matches these filters. Clear a filter to see more.' : 'When you pay for approved extra hours or add them to an installment, it shows here.'}
            emptyAction={
              records.length ? null : (
              <Link className="btn" to="/advising/extra-hours">
                See my extra hours →
              </Link>
              )
            }
          />
          {pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </section>
      )}
    </Shell>
  );
}
