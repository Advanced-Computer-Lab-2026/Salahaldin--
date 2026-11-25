import { useCallback, useEffect, useState } from 'react';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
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
        <div className="col u-gap-6 u-ai-flex-start">
          {r.requestId && requestTo ? (
            <Link to={requestTo(r.requestId)} aria-label={`Open extra-hours request ${shortId(r.requestId)}`}>
              {shortId(r.requestId)}
            </Link>
          ) : (
            shortId(r.requestId)
          )}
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
      render: (r) => (
        <Link className="btn sm" to={openTo(r.id)} aria-label={`Open the details of the ${r.status.toLowerCase()} record from ${formatDateTime(r.createdAt)}`}>
          Details
        </Link>
      )
    }
  ];
}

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

  const [params, setSearchParams] = useSearchParams();
  const applied = readSearch(params);
  const searching = Boolean(applied.value);
  const filters = readFilters(params);
  const filtering = FILTER_KEYS.some((key) => filters[key]);
  const dateError = filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo ? 'The "from" date must be on or before the "to" date.' : '';

  const setParams = (changes) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        return next;
      },
      { replace: true }
    );
  const noSearch = Object.fromEntries(SEARCH_KEYS.map((key) => [key, '']));
  const noFilters = Object.fromEntries(FILTER_KEYS.map((key) => [key, '']));
  const [by, setBy] = useState(applied.by || 'studentId');
  const [text, setText] = useState(applied.value);
  const [searchError, setSearchError] = useState('');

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

  const { dateFrom, dateTo, settlementOption, status } = filters;
  useEffect(() => {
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

  const records = dateError ? [] : list.data;
  const ready = list.status === 'ready' && !dateError;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  useEffect(() => setExportError(''), [applied.by, applied.value, dateFrom, dateTo, settlementOption, status]);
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
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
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
      help="Every extra-hours payment attempt and deferred charge, newest first. A retried payment shows each attempt."
    >
      <PageHead
        title="History & finance"
        subtitle="The extra-hours payments, deferred charges, refunds and cancellations of every advising student."
        actions={
          list.status !== 'unavailable' && (
            <div className="col u-gap-6 u-ai-flex-end">
              <button type="button" className="btn pri" onClick={exportPdf} aria-describedby="financialrecords-why-0" disabled={!canExport}>
                <i className="ic ic-down" aria-hidden="true" />
                {exporting ? 'Preparing PDF…' : searching || filtering ? 'Export shown records' : 'Export PDF'}
              </button>
              {exportBlocked && <ReasonBox id="financialrecords-why-0">{exportBlocked}</ReasonBox>}
            </div>
          )
        }
      />
      <HistoryTabs base={viewer.base} current="finance" />

      {exportError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not export the records</b>
            <span>{exportError}</span>
            <span>The list below is still correct.</span>
          </div>
        </div>
      )}

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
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
        <Window label="Extra-hours financial records" bodyClassName={null}>
          {list.status !== 'unavailable' && (
            <FilterBar
              id="finance"
              lead={
                <form className="fin-search" role="search" aria-label="Search the financial records" onSubmit={search} noValidate>
                  <Dropdown
                    id="fin-search-by"
                    label="Search by"
                    prefix
                    anyLabel={null}
                    value={by}
                    options={SEARCH_KEYS.map((key) => ({ value: key, label: SEARCH_BY[key].label }))}
                    onChange={(value) => {
                      setBy(value);
                      setSearchError('');
                    }}
                  />
                  <span className="srchw">
                    <i className="ic ic-search" aria-hidden="true" />
                    <input
                      className="srchin"
                      type="search"
                      aria-label={SEARCH_BY[by].label}
                      aria-describedby="fin-search-help"
                      aria-invalid={Boolean(searchError)}
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && (text || searching)) {
                          event.preventDefault();
                          clearSearch();
                        }
                      }}
                      placeholder={SEARCH_BY[by].placeholder}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </span>
                  <button type="submit" className="btn">
                    Search
                  </button>
                  <span id="fin-search-help" className={searchError ? 'msg-err fin-help' : 'help fin-help'}>
                    {searchError || `${SEARCH_BY[by].help} Enter searches, Esc clears.`}
                  </span>
                </form>
              }
              filters={[
                {
                  key: 'settlementOption',
                  label: 'Settlement option',
                  inline: true,
                  value: settlementOption,
                  options: SETTLEMENT_OPTIONS.map((o) => ({ value: o, label: o })),
                  onChange: (value) => setParams({ settlementOption: value })
                },
                { key: 'status', label: 'Status', inline: true, value: status, options: RECORD_STATUSES.map((x) => ({ value: x, label: x })), onChange: (value) => setParams({ status: value }) },
                { key: 'dateFrom', label: 'From', type: 'date', value: dateFrom, max: dateTo || undefined, onChange: (value) => setParams({ dateFrom: value }) },
                { key: 'dateTo', label: 'To (included)', type: 'date', value: dateTo, min: dateFrom || undefined, onChange: (value) => setParams({ dateTo: value }) }
              ]}
              extraChips={searching ? [{ key: 'search', label: `Search: ${SEARCH_BY[applied.by].describe(applied.value)}`, onRemove: clearSearch }] : []}
              onClearAll={() => {
                setText('');
                setSearchError('');
                setParams({ ...noSearch, ...noFilters });
              }}
            />
          )}
          {dateError && (
            <div className="win-b">
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>{dateError} Fix the dates to see results.</span>
              </div>
            </div>
          )}
          {ready && <ResultCaption shown={records.length} noun={records.length === 1 ? 'record' : 'records'} extra={records.length ? summary(records).split(' · ').slice(1).join(' · ') : null} />}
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
                    ? `No record ${searching ? `with ${SEARCH_BY[applied.by].describe(applied.value)} ` : ''}matches these filters. Change them, or choose Clear all.`
                    : searching
                      ? `No record has ${SEARCH_BY[applied.by].describe(applied.value)}. The search needs the whole value, not part of it. Check it, or remove the search.`
                      : 'A record appears here when an advising student pays for extra hours or adds them to an installment.'
            }
          />
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
