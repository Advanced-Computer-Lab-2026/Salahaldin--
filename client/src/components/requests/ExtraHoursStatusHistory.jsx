import { useEffect, useState } from 'react';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import './ExtraHoursStatusHistory.css';

// req 95 (Advising Student, Advisor, Coordinator): the status and decision history of one extra-hours request, from
// the request to the Coordinator's decision and each step of the settlement (Awaiting Payment Choice, Paid, Deferred
// to Next Installment, Failed, Cancelled or Refunded). Shown on the student's request page and on the Advisor's and
// Coordinator's. The contract is in services/requestsApi.js.
//
// <ExtraHoursStatusHistory requestId={id} refreshKey={reloadKey} />   refreshKey reloads it after a change on the page.

const METHODS = { Wallet: 'from the wallet', Gateway: 'by card', Deferred: 'to the next installment' };

// What happened, in words, for each status the history can hold.
function describe(event) {
  const amount = Number.isFinite(event.amount) ? formatMoney(event.amount) : '';
  switch (event.status) {
    case 'Pending':
      return 'Requested. Waiting for the Coordinator’s decision.';
    case 'Approved':
      return 'Approved by the Coordinator.';
    case 'Rejected':
      return 'Rejected by the Coordinator.';
    case 'Withdrawn':
      return 'Withdrawn before the Coordinator decided.';
    case 'Awaiting Payment Choice':
      return 'Waiting for the student to pay now or add it to the next installment.';
    case 'Paid':
      return `Paid${amount ? ` ${amount}` : ''}${METHODS[event.method] && event.method !== 'Deferred' ? ` ${METHODS[event.method]}` : ''}.`;
    case 'Deferred to Next Installment':
      return `${amount || 'The amount'} added to the next installment. Nothing was charged.`;
    case 'Failed':
      return `A payment${amount ? ` of ${amount}` : ''}${METHODS[event.method] && event.method !== 'Deferred' ? ` ${METHODS[event.method]}` : ''} failed.`;
    case 'Cancelled':
      return 'The deferred charge was cancelled and taken off the installment.';
    case 'Refunded':
      return `${amount || 'The amount'} was refunded to the wallet.`;
    default:
      return event.status || 'Status changed.';
  }
}

// Oldest first, as a history reads. Events at the same moment keep the server's order (the sort is stable). Each
// gets a key from its place in the server's list, since two events can share a time and a status.
const oldestFirst = (events) =>
  events.map((e, i) => ({ ...e, key: `event-${i}` })).sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0));

const COLUMNS = [
  { key: 'at', header: 'When', width: '180px', render: (e) => (e.at ? formatDateTime(e.at) : '—') },
  { key: 'status', header: 'Status', width: '210px', render: (e) => <span className={statusChipClass(e.status)}>{e.status === 'Pending' ? 'Requested' : e.status}</span> },
  {
    key: 'what',
    header: 'What happened',
    width: 'minmax(0,2fr)',
    render: (e) => (
      <>
        {describe(e)}
        {e.reference && <span className="sub">Reference {e.reference}</span>}
        {e.note && <span className="sub">Note: “{e.note}”</span>}
      </>
    )
  },
  {
    key: 'by',
    header: 'By',
    width: 'minmax(0,1fr)',
    render: (e) =>
      e.by ? (
        <>
          {e.by.fullName}
          {e.by.role && <span className="sub">{ROLE_LABELS[getRoleKey(e.by)] || e.by.role}</span>}
        </>
      ) : (
        <span className="mut">—</span>
      )
  }
];

export default function ExtraHoursStatusHistory({ requestId, refreshKey = 0 }) {
  const [history, setHistory] = useState({ status: 'loading', data: null, error: '' });
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setHistory((prev) => (prev.status === 'ready' ? prev : { status: 'loading', data: null, error: '' }));
    extraHoursRequestsApi
      .statusHistory(requestId, { signal: controller.signal })
      .then((data) => {
        if (!data || !Array.isArray(data.events)) {
          throw new Error('The server sent the history in an unexpected format, so it cannot be shown. Tell the team.');
        }
        setHistory({ status: 'ready', data: { ...data, events: oldestFirst(data.events) }, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 501: the endpoint is not built yet. Say so instead of offering a retry that cannot help.
        setHistory({ status: err.status === 501 ? 'unavailable' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [requestId, refreshKey, retryKey]);

  const data = history.data;

  return (
    <Window
      title="STATUS_HISTORY"
      icon="clock"
      bodyClassName="win-b col"
      footer={
        history.status === 'ready' ? (
          <span className="mut" aria-live="polite">
            Now: decision {data.coordinatorDecision || '—'} · settlement {data.settlementStatus || 'none yet'}
          </span>
        ) : undefined
      }
    >
      {history.status === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div>The status history is not available yet: the server cannot list it yet. The decision and settlement above are up to date.</div>
        </div>
      )}
      {history.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the status history</b>
            <span>{history.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setRetryKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
      {(history.status === 'loading' || history.status === 'ready') && (
        <DataTable
          label="Status and decision history"
          className="ehh-table"
          columns={COLUMNS}
          rows={data?.events || []}
          getRowKey={(e) => e.key}
          loading={history.status === 'loading'}
          emptyTitle="No history yet"
          emptyMessage="Each step of this request appears here: the request, the decision and every payment step."
        />
      )}
    </Window>
  );
}
