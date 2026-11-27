import { useEffect, useState } from 'react';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import Timeline from '../paper/Timeline.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import './ExtraHoursStatusHistory.css';

const DECISION_ACTIONS = ['Submitted', 'Approved', 'Rejected', 'Withdrawn'];

function eventStatus(e) {
  if (e.action === 'Submitted') return 'Pending';
  if (DECISION_ACTIONS.includes(e.action)) return e.coordinatorDecision || e.action;
  return e.settlementStatus || e.coordinatorDecision || '';
}

function describeEvent(e) {
  switch (e.action) {
    case 'Submitted':
      return 'Requested. Waiting for the Coordinator’s decision.';
    case 'Approved':
      return 'Approved by the Coordinator.';
    case 'Rejected':
      return 'Rejected by the Coordinator.';
    case 'Withdrawn':
      return 'Withdrawn before the Coordinator decided.';
    case 'Payment choice confirmed':
      return e.settlementOption === 'Next Installment' ? 'Chose to add it to the next installment.' : 'Chose to pay now.';
    case 'Wallet payment succeeded':
      return 'Paid from the wallet.';
    case 'Charge deferred':
      return 'Added to the next installment. Nothing was charged.';
    default:
      return e.action ? `${e.action}.` : 'Status changed.';
  }
}

function Actor({ actor }) {
  if (!actor || typeof actor !== 'object' || !actor.fullName) return <span className="mut">—</span>;
  return (
    <>
      {actor.fullName}
      {actor.role && <span className="sub">{ROLE_LABELS[getRoleKey(actor)] || actor.role}</span>}
    </>
  );
}

const STEP_COLUMNS = [
  { key: 'at', header: 'When', width: '180px', render: (e) => (e.at ? formatDateTime(e.at) : '—') },
  {
    key: 'status',
    header: 'Status',
    width: '210px',
    render: (e) => {
      const status = eventStatus(e);
      return status ? <span className={statusChipClass(status)}>{e.action === 'Submitted' ? 'Requested' : status}</span> : <span className="mut">—</span>;
    }
  },
  {
    key: 'what',
    header: 'What happened',
    width: 'minmax(0,2fr)',
    render: (e) => (
      <>
        {describeEvent(e)}
        {e.note && <span className="sub">Note: “{e.note}”</span>}
      </>
    )
  },
  { key: 'by', header: 'By', width: 'minmax(0,1fr)', render: (e) => <Actor actor={e.actor} /> }
];

const METHODS = { Wallet: 'Wallet', Gateway: 'Card (payment gateway)', Deferred: 'Next installment' };

const PAYMENT_COLUMNS = [
  { key: 'at', header: 'When', width: '180px', render: (s) => (s.createdAt ? formatDateTime(s.createdAt) : '—') },
  { key: 'status', header: 'Status', width: '130px', render: (s) => <span className={statusChipClass(s.status)}>{s.status}</span> },
  {
    key: 'method',
    header: 'Payment',
    width: 'minmax(0,1.2fr)',
    render: (s) => (
      <>
        {METHODS[s.method] || s.method || '—'}
        {s.installmentLabel && <span className="sub">{s.installmentLabel}</span>}
      </>
    )
  },
  { key: 'amount', header: 'Amount', width: '120px', render: (s) => formatMoney(s.amount) },
  {
    key: 'reference',
    header: 'Reference',
    width: 'minmax(0,1.2fr)',
    render: (s) => {
      const reference = s.transactionReference || s.deferredChargeReference;
      return (
        <>
          {reference ? <span className="ehh-ref">{reference}</span> : <span className="mut">—</span>}
          {s.reversedAt && (
            <span className="sub">
              {s.status === 'Cancelled' ? 'Cancelled' : 'Refunded'} {formatDateTime(s.reversedAt)}
            </span>
          )}
        </>
      );
    }
  }
];

const TONES = { Approved: 'good', Paid: 'good', Succeeded: 'good', Rejected: 'bad', Failed: 'bad', Cancelled: 'bad' };

function timelineEvents(data, stepsOnly = false) {
  const steps = data.events.map((e) => {
    const status = e.action === 'Submitted' ? 'Sent' : eventStatus(e) || e.action || 'Step';
    const by = e.actor?.fullName ? `By ${e.actor.fullName}.` : '';
    return {
      key: e.key,
      at: Date.parse(e.at) || 0,
      title: status,
      text: [describeEvent(e), e.note ? `Note: “${e.note}”` : '', by].filter(Boolean).join(' '),
      when: e.at ? formatDateTime(e.at) : '—',
      tone: TONES[status]
    };
  });
  // stepsOnly: the recorded steps already include every payment, so the payment records would repeat them.
  const payments = (stepsOnly && data.events.length ? [] : data.settlements).map((s) => {
    const reference = s.transactionReference || s.deferredChargeReference;
    return {
      key: s.key,
      at: Date.parse(s.createdAt) || 0,
      title: s.status || 'Payment',
      text: [
        [METHODS[s.method] || s.method, s.installmentLabel, s.amount != null ? formatMoney(s.amount) : ''].filter(Boolean).join(' · '),
        reference ? `Reference ${reference}.` : '',
        s.reversedAt ? `${s.status === 'Cancelled' ? 'Cancelled' : 'Refunded'} ${formatDateTime(s.reversedAt)}.` : ''
      ]
        .filter(Boolean)
        .join(' '),
      when: s.createdAt ? formatDateTime(s.createdAt) : '—',
      tone: TONES[s.status]
    };
  });
  const all = [...steps, ...payments].sort((a, b) => b.at - a.at);
  if (data.coordinatorDecision === 'Pending' && all[0]?.title === 'Sent') {
    all.unshift({ ...all[0], key: 'now', title: 'Pending', text: 'Waiting for the coordinator to decide.' });
  }
  return all.map((event, index) => ({ ...event, now: index === 0 }));
}

const oldestFirst = (rows, dateKey, prefix) =>
  rows.map((row, i) => ({ ...row, key: `${prefix}-${i}` })).sort((a, b) => (Date.parse(a[dateKey]) || 0) - (Date.parse(b[dateKey]) || 0));

export default function ExtraHoursStatusHistory({ requestId, refreshKey = 0, compact = false, bare = false, hideNow = false, stepsOnly = false }) {
  const [history, setHistory] = useState({ status: 'loading', data: null, error: '' });
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setHistory((prev) => (prev.status === 'ready' ? prev : { status: 'loading', data: null, error: '' }));
    extraHoursRequestsApi
      .statusHistory(requestId, { signal: controller.signal })
      .then((data) => {
        if (!data || !Array.isArray(data.events) || (data.settlements !== undefined && !Array.isArray(data.settlements))) {
          throw new Error('The server sent the history in an unexpected format, so it cannot be shown. Tell the team.');
        }
        setHistory({
          status: 'ready',
          data: {
            ...data,
            events: oldestFirst(data.events, 'at', 'step'),
            settlements: oldestFirst(data.settlements || [], 'createdAt', 'payment')
          },
          error: ''
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setHistory({ status: err.status === 501 ? 'unavailable' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [requestId, refreshKey, retryKey]);

  const data = history.data;
  const ready = history.status === 'ready';

  const now =
    ready && !hideNow ? (
      <span className="mut" aria-live="polite">
        Now: decision {data.coordinatorDecision || '—'} · settlement {data.settlementStatus || 'none yet'}
        {data.settlementOption ? ` (${data.settlementOption})` : ''}
      </span>
    ) : undefined;
  const Frame = bare ? Bare : compact ? Pane : Window;
  const short = compact || bare;

  return (
    <Frame title="Status history" icon="clock" bodyClassName="win-b col" footer={now}>
      {history.status === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div>The status history is not available yet: the server cannot list it yet. The decision and settlement above are up to date.</div>
        </div>
      )}
      {history.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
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
      {history.status === 'loading' && (
        <p className="px u-m-0" role="status">
          Loading
          <span className="cur" />
        </p>
      )}

      {ready && (
        <>
          {data.historyComplete === false && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                The history of this request is incomplete: some of its steps happened before steps were recorded, so they are not listed. The decision and
                settlement above are up to date.
              </div>
            </div>
          )}

          {short &&
            (data.events.length + data.settlements.length > 0 ? (
              <Timeline label="Status history" events={timelineEvents(data, stepsOnly)} />
            ) : (
              <p className="mut u-m-0">The request, the Coordinator’s decision and the payment choice appear here as they happen.</p>
            ))}

          {!short && (
            <>
              <div className="col u-gap-8">
                <span className="lbl">Steps</span>
                <DataTable
                  label="Decision and status steps"
                  className="ehh-table"
                  columns={STEP_COLUMNS}
                  rows={data.events}
                  getRowKey={(e) => e.key}
                  emptyTitle="No steps recorded"
                  emptyMessage="The request, the Coordinator’s decision and the payment choice appear here as they happen."
                />
              </div>

              <div className="col u-gap-8">
                <span className="lbl">Payments</span>
                <DataTable
                  label="Payment attempts and deferred charges"
                  className="ehh-table"
                  columns={PAYMENT_COLUMNS}
                  rows={data.settlements}
                  getRowKey={(s) => s.key}
                  emptyTitle="No payment yet"
                  emptyMessage="Each payment attempt or deferred charge appears here, with its amount, method and reference."
                />
              </div>
            </>
          )}
        </>
      )}
    </Frame>
  );
}

function Pane({ title, footer, children }) {
  return (
    <section className="ehh-pane" aria-label={title}>
      <div className="shd">
        <h2>{title}</h2>
      </div>
      <div className="col ehh-pb">{children}</div>
      {footer && <div className="ehh-now">{footer}</div>}
    </section>
  );
}

function Bare({ footer, children }) {
  return (
    <div className="col ehh-pb ehh-bare">
      {children}
      {footer && <div className="ehh-now">{footer}</div>}
    </div>
  );
}
