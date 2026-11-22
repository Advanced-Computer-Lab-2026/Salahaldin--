import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { saveFile } from '../../utils/saveFile.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { FILTER_KEYS, RECORD_STATUSES, SEARCH_KEYS, SETTLEMENT_OPTIONS, financialRecordsApi } from '../../services/financialRecordsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import { FINANCE_VIEWERS, METHOD_LABELS, recordTo, shortId } from '../../utils/financialRecords.js';
import './FinancialRecordsPage.css';

// req 98 (Coordinator, Administrator): the extra-hours financial records, "History & finance" > "Financial records".
//   /coordinator/history/finance, /admin/history/finance
// Each record: the student, the request, the amount, the settlement option, the transaction or deferred-charge
// reference, the relevant date and the status. One record per payment attempt or deferred charge, newest first.
// req 99: search by a student ID, a request ID, or a transaction or deferred-charge reference. The server matches
// whole values only, so the page searches when asked (Enter or Search), not on every letter. The search lives in the
// address (?studentId=, ?requestId= or ?reference=), so Back and a reload keep it.
// req 100: filter by date range, settlement option and status, together with the search (see readFilters).
// req 127: Export PDF (top right) downloads exactly the records shown, with the same search and filters.
// req 101: each row's Details opens that record (FinancialRecordPage), carrying the search and filters in ?list= so
// "Back to the records" returns to the same results.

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

// req 100: the filters in the address (?dateFrom=&dateTo=&settlementOption=&status=). They combine with each other and
// with the search, and are filtered on the server. A value the page does not offer (typed into the address) is
// ignored rather than sent.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function readFilters(params) {
  const get = (key) => (params.get(key) || '').trim();
  return {
    dateFrom: DAY.test(get('dateFrom')) ? get('dateFrom') : '',
    dateTo: DAY.test(get('dateTo')) ? get('dateTo') : '',
    settlementOption: SETTLEMENT_OPTIONS.includes(get('settlementOption')) ? get('settlementOption') : '',
    status: RECORD_STATUSES.includes(get('status')) ? get('status') : ''
  };
}

// The search in the address: the first key with a value. A malformed request ID (typed into the address) is ignored
// rather than sent, as the server would only refuse it.
function readSearch(params) {
  for (const key of SEARCH_KEYS) {
    const value = (params.get(key) || '').trim();
    if (value && (key !== 'requestId' || REQUEST_ID.test(value))) return { by: key, value };
  }
  return { by: '', value: '' };
}

const VIEWERS = FINANCE_VIEWERS;

function columns(requestTo, showRequest, openTo) {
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
    { key: 'status', header: 'Status', width: '120px', render: (r) => <span className={statusChipClass(r.status)}>{r.status}</span> },
    {
      key: 'open',
      header: '',
      width: '110px',
      // req 101: open this record's details. The link keeps the list's search and filters for the way back.
      render: (r) => (
        <Link className="btn sm" to={openTo(r.id)} aria-label={`Open the details of the ${r.status.toLowerCase()} record from ${formatDateTime(r.createdAt)}`}>
          Details
        </Link>
      )
    }
  ];
}

// "6 records · 1 paid · 2 refunded …", in a fixed order. No grand total of the amounts: it would add paid, failed and
// cancelled attempts into a number that means nothing.
const STATUS_ORDER = ['Pending', 'Paid', 'Deferred', 'Failed', 'Cancelled', 'Refunded'];
// "Matching student ID “50-10808”, Pay Now, paid, from 1 Sep 2026: ", in front of the summary when anything applies.
function matchingText(applied, searching, filters) {
  const parts = [];
  if (searching) parts.push(SEARCH_BY[applied.by].describe(applied.value));
  if (filters.settlementOption) parts.push(filters.settlementOption);
  if (filters.status) parts.push(filters.status.toLowerCase());
  if (filters.dateFrom) parts.push(`from ${formatDate(filters.dateFrom)}`);
  if (filters.dateTo) parts.push(`to ${formatDate(filters.dateTo)}`);
  return parts.length ? `Matching ${parts.join(', ')}: ` : '';
}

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

  const [params, setSearchParams] = useSearchParams();
  const applied = readSearch(params);
  const searching = Boolean(applied.value);
  const filters = readFilters(params);
  const filtering = FILTER_KEYS.some((key) => filters[key]);
  const dateError = filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo ? 'The "from" date must be on or before the "to" date.' : '';

  // One address update for any number of keys, so the search and the filters never overwrite each other.
  const setParams = (changes) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        return next;
      },
      { replace: true }
    );
  // A new search replaces the old one (only one kind at a time) and keeps the filters.
  const noSearch = Object.fromEntries(SEARCH_KEYS.map((key) => [key, '']));
  const noFilters = Object.fromEntries(FILTER_KEYS.map((key) => [key, '']));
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
    setParams({ ...noSearch, [by]: value });
  };
  const clearSearch = () => {
    setText('');
    setSearchError('');
    setParams(noSearch);
  };
  const showRequest = (requestId) => setParams({ ...noSearch, requestId });
  const clearFilters = () => setParams(noFilters);

  const { dateFrom, dateTo, settlementOption, status } = filters;
  useEffect(() => {
    // A reversed date range cannot match anything: say so at the dates instead of asking the server.
    if (dateError) return undefined;
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    financialRecordsApi
      .list({ ...(applied.by ? { [applied.by]: applied.value } : {}), dateFrom, dateTo, settlementOption, status }, { signal: controller.signal })
      .then((records) => setList({ status: 'ready', data: records, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey, applied.by, applied.value, dateFrom, dateTo, settlementOption, status, dateError]);

  // Nothing is shown for a reversed range: the old list would look like the answer to it.
  const records = dateError ? [] : list.data;
  const ready = list.status === 'ready' && !dateError;
  const count = (status) => records.filter((r) => r.status === status).length;

  // req 127: export what the list shows as a PDF: the applied search and filters (a search typed but not yet sent with
  // Enter or Search is not part of the list, so it is not part of the export either). Only once the list is loaded.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  useEffect(() => setExportError(''), [applied.by, applied.value, dateFrom, dateTo, settlementOption, status]); // an old failure is not about the new list
  const exportBlocked = ready && records.length === 0 ? 'Nothing to export: no records are shown.' : '';
  const canExport = ready && !exportBlocked && !exporting;

  const exportPdf = async () => {
    setExporting(true);
    setExportError('');
    try {
      const blob = await financialRecordsApi.exportPdf({
        ...(applied.by ? { [applied.by]: applied.value } : {}),
        dateFrom,
        dateTo,
        settlementOption,
        status
      });
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()); // 2026-11-22
      saveFile(blob, `extra-hours-financial-records-${today}.pdf`);
      const n = records.length;
      setToast(`The ${searching || filtering ? 'matching ' : ''}financial records were exported as a PDF (${n} ${n === 1 ? 'record' : 'records'}).`);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Shell
      path={[viewer.segment, 'HISTORY', 'FINANCIAL_RECORDS']}
      tip="Every extra-hours payment attempt and deferred charge, newest first. A retried payment shows each attempt."
      keybar={[
        { label: searching || filtering ? 'MATCHING' : 'RECORDS', value: ready ? `${records.length}` : '–' },
        { label: 'PAID', value: ready ? `${count('Paid')}` : '–' },
        { label: 'DEFERRED', value: ready ? `${count('Deferred')}` : '–' }
      ]}
    >
      <PageHead
        title="History & finance"
        subtitle="The extra-hours payments, deferred charges, refunds and cancellations of every advising student."
        actions={
          list.status !== 'unavailable' && (
            <div className="col" style={{ gap: 6, alignItems: 'flex-end' }}>
              <button type="button" className="btn pri" onClick={exportPdf} disabled={!canExport}>
                <i className="ic ic-down" aria-hidden="true" />
                {exporting ? 'Preparing PDF…' : searching || filtering ? 'Export shown records' : 'Export PDF'}
              </button>
              {exportBlocked && <span className="help">{exportBlocked}</span>}
            </div>
          )
        }
      />
      <HistoryTabs base={viewer.base} current="finance" />

      {exportError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not export the records</b>
            <span>{exportError}</span>
            <span>The list below is still correct.</span>
          </div>
        </div>
      )}

      {list.status !== 'unavailable' && (
        <Window title="Search and filters" icon="search" bodyClassName="win-b col">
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

          {/* req 100: each filter applies as soon as it changes. */}
          <div className="fin-filters" role="group" aria-label="Filter the financial records">
            <Field
              id="fin-filter-option"
              label="Settlement option"
              as="select"
              value={settlementOption}
              onChange={(event) => setParams({ settlementOption: event.target.value })}
            >
              <option value="">All options</option>
              {SETTLEMENT_OPTIONS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Field>
            <Field id="fin-filter-status" label="Status" as="select" value={status} onChange={(event) => setParams({ status: event.target.value })}>
              <option value="">All statuses</option>
              {RECORD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Field>
            <Field
              id="fin-filter-from"
              label="From"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setParams({ dateFrom: event.target.value })}
              error={dateError}
            />
            <Field
              id="fin-filter-to"
              label="To"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setParams({ dateTo: event.target.value })}
              help="Both days are included."
            />
            <button type="button" className="btn" onClick={clearFilters} disabled={!filtering}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear filters
            </button>
          </div>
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
              {dateError
                ? 'No results until the dates are fixed'
                : list.status === 'loading'
                  ? 'Loading…'
                  : ready
                    ? `${matchingText(applied, searching, filters)}${summary(records)}`
                    : 'Not available yet'}
            </span>
          }
        >
          <DataTable
            label="Extra-hours financial records"
            className="fin-table"
            columns={columns(viewer.requestTo, applied.by === 'requestId' ? null : showRequest, (id) => ({
              pathname: recordTo(viewer.base, id),
              search: params.toString() ? `?list=${encodeURIComponent(params.toString())}` : ''
            }))}
            rows={records}
            getRowKey={(r) => r.id}
            loading={list.status === 'loading' && !dateError}
            emptyTitle={dateError ? 'Check the dates' : searching || filtering ? 'No matches' : 'No records yet'}
            emptyMessage={
              list.status === 'unavailable'
                ? 'Nothing to show until the server can list the records.'
                : dateError
                  ? 'Fix the dates above to see the matching records.'
                  : filtering
                    ? `No record ${searching ? `with ${SEARCH_BY[applied.by].describe(applied.value)} ` : ''}matches these filters. Change them, or choose Clear filters.`
                    : searching
                      ? `No record has ${SEARCH_BY[applied.by].describe(applied.value)}. The search needs the whole value, not part of it. Check it, or choose Clear search.`
                      : 'A record appears here when an advising student pays for extra hours or adds them to an installment.'
            }
          />
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
