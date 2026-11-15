import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { SEARCH_KEYS, financialRecordsApi } from '../../services/financialRecordsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import './FinancialRecordsPage.css';

// req 98 (Coordinator, Administrator): the extra-hours financial records, "History & finance" > "Financial records".
//   /coordinator/history/finance, /admin/history/finance
// Each record: the student, the request, the amount, the settlement option, the transaction or deferred-charge
// reference, the relevant date and the status. One record per payment attempt or deferred charge, newest first.
// req 99: search by a student ID, a request ID, or a transaction or deferred-charge reference. The server matches
// whole values only, so the page searches when asked (Enter or Search), not on every letter. The search lives in the
// address (?studentId=, ?requestId= or ?reference=), so Back and a reload keep it.

const SEARCH_BY = {
  studentId: {
    label: 'Student ID',
    placeholder: 'e.g. 52-10101',
    help: 'The whole student ID.',
    describe: (v) => `student ID “${v}”`
  },
  requestId: {
    label: 'Request ID',
    placeholder: 'The request’s full ID',
    help: 'The full 24-character ID, from the address of the request’s page. Or choose Its records on a row below.',
    describe: (v) => `request ${shortId(v)}`
  },
  reference: {
    label: 'Reference',
    placeholder: 'e.g. TXN-2026-000731 or DEF-2026-0042',
    help: 'A whole transaction reference (TXN-…, WAL-…) or deferred-charge reference (DEF-…). Capitals do not matter.',
    describe: (v) => `reference “${v}”`
  }
};
const REQUEST_ID = /^[0-9a-f]{24}$/i;

// The search in the address: the first key with a value. A malformed request ID (typed into the address) is ignored
// rather than sent, as the server would only refuse it.
function readSearch(params) {
  for (const key of SEARCH_KEYS) {
    const value = (params.get(key) || '').trim();
    if (value && (key !== 'requestId' || REQUEST_ID.test(value))) return { by: key, value };
  }
  return { by: '', value: '' };
}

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

function columns(requestTo, showRequest) {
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
      width: '140px',
      render: (r) => (
        <div className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
          {r.requestId && requestTo ? (
            <Link to={requestTo(r.requestId)} aria-label={`Open extra-hours request ${shortId(r.requestId)}`}>
              {shortId(r.requestId)}
            </Link>
          ) : (
            shortId(r.requestId)
          )}
          {/* req 99: the request search needs the full ID, which the list only shortens; this searches it directly. */}
          {r.requestId && showRequest && (
            <button type="button" className="btn sm" onClick={() => showRequest(r.requestId)} aria-label={`Show only the records of request ${shortId(r.requestId)}`}>
              Its records
            </button>
          )}
        </div>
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

  const [params, setParams] = useSearchParams();
  const applied = readSearch(params);
  const searching = Boolean(applied.value);
  const [by, setBy] = useState(applied.by || 'studentId');
  const [text, setText] = useState(applied.value);
  const [searchError, setSearchError] = useState('');

  // Keep the form in step when the address changes from outside (Back, Clear search, Its records).
  useEffect(() => {
    if (applied.by) setBy(applied.by);
    setText(applied.value);
    setSearchError('');
  }, [applied.by, applied.value]);

  const search = (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return setSearchError(`Type a ${SEARCH_BY[by].label.toLowerCase()} to search for.`);
    if (by === 'requestId' && !REQUEST_ID.test(value)) {
      return setSearchError('A request ID is 24 characters: the digits 0–9 and the letters a–f.');
    }
    setSearchError('');
    setParams({ [by]: value });
  };
  const clearSearch = () => {
    setText('');
    setSearchError('');
    setParams({});
  };
  const showRequest = (requestId) => setParams({ requestId });

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    financialRecordsApi
      .list(applied.by ? { [applied.by]: applied.value } : {}, { signal: controller.signal })
      .then((records) => setList({ status: 'ready', data: records, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey, applied.by, applied.value]);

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

      {list.status !== 'unavailable' && (
        <Window title="Search" icon="search">
          <form className="fin-search" role="search" aria-label="Search the financial records" onSubmit={search} noValidate>
            <Field
              id="fin-search-by"
              label="Search by"
              as="select"
              value={by}
              onChange={(event) => {
                setBy(event.target.value);
                setSearchError('');
              }}
            >
              {SEARCH_KEYS.map((key) => (
                <option key={key} value={key}>
                  {SEARCH_BY[key].label}
                </option>
              ))}
            </Field>
            <Field
              id="fin-search-text"
              label={SEARCH_BY[by].label}
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && (text || searching)) {
                  event.preventDefault();
                  clearSearch();
                }
              }}
              placeholder={SEARCH_BY[by].placeholder}
              help={`${SEARCH_BY[by].help} Enter searches, Esc clears.`}
              error={searchError}
              autoComplete="off"
              spellCheck={false}
            />
            <div className="row" style={{ gap: 8 }}>
              <button type="submit" className="btn pri">
                <i className="ic ic-search" aria-hidden="true" />
                Search
              </button>
              <button type="button" className="btn" onClick={clearSearch} disabled={!searching && !text}>
                <i className="ic ic-x" aria-hidden="true" />
                Clear search
              </button>
            </div>
          </form>
        </Window>
      )}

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
              {list.status === 'loading'
                ? 'Loading…'
                : ready
                  ? `${searching ? `Matching ${SEARCH_BY[applied.by].describe(applied.value)}: ` : ''}${summary(records)}`
                  : 'Not available yet'}
            </span>
          }
        >
          <DataTable
            label="Extra-hours financial records"
            className="fin-table"
            columns={columns(viewer.requestTo, applied.by === 'requestId' ? null : showRequest)}
            rows={records}
            getRowKey={(r) => r.id}
            loading={list.status === 'loading'}
            emptyTitle={searching ? 'No matches' : 'No records yet'}
            emptyMessage={
              list.status === 'unavailable'
                ? 'Nothing to show until the server can list the records.'
                : searching
                  ? `No record has ${SEARCH_BY[applied.by].describe(applied.value)}. The search needs the whole value, not part of it. Check it, or choose Clear search.`
                  : 'A record appears here when an advising student pays for extra hours or adds them to an installment.'
            }
          />
        </Window>
      )}
    </Shell>
  );
}
