import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import RangeFields from '../../components/ui/RangeFields.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { saveFile } from '../../utils/saveFile.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { RECORD_STATUSES, SETTLEMENT_OPTIONS, financialRecordsApi } from '../../services/financialRecordsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDay, formatDate } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import { FINANCE_VIEWERS, recordTo, settlementText, shortId, STATUS_TEXT, STATUS_CHIP } from '../../utils/financialRecords.js';
import { rangeDays, rangeFilter, readDay, readRange, todayInCairo } from '../../utils/dateRange.js';
import { describeRange } from './ActivityHistoryPage.jsx';
import './FinancialRecordsPage.css';

const STUDENT_ID = /^\d{2}-\d{4,5}$/;
const REQUEST_ID = /^[0-9a-f]{24}$/i;
const SEARCH_DELAY = 400;
const OPTION_TEXT = { 'Pay Now': 'Pay now', 'Next Installment': 'Next installment' };

function searchKey(text) {
  if (!text) return {};
  if (STUDENT_ID.test(text)) return { studentId: text };
  if (REQUEST_ID.test(text)) return { requestId: text };
  return { reference: text };
}

function readFilters(params) {
  const get = (key) => (params.get(key) || '').trim();
  return {
    search: get('search'),
    range: readRange(get('range')),
    from: readDay(get('from')),
    to: readDay(get('to')),
    settlementOption: SETTLEMENT_OPTIONS.includes(get('settlementOption')) ? get('settlementOption') : '',
    status: RECORD_STATUSES.includes(get('status')) ? get('status') : ''
  };
}

const COLUMNS = [
  {
    key: 'student',
    header: 'Student · request',
    width: 'minmax(0,1.2fr)',
    sortKey: 'student',
    render: (r) => (
      <>
        <span className="nm">{r.student?.fullName || 'Student no longer exists'}</span>
        <span className="sub">{[r.student?.studentId, `request ${shortId(r.requestId)}`].filter(Boolean).join(' · ')}</span>
      </>
    )
  },
  { key: 'amount', header: 'Amount', width: '130px', align: 'right', sortKey: 'amount', render: (r) => <span className="fin-money">{formatMoney(r.amount)}</span> },
  {
    key: 'option',
    header: 'Settlement · reference',
    width: 'minmax(0,1.5fr)',
    sortKey: 'option',
    render: (r) => (
      <>
        {settlementText(r)}
        <span className="sub fin-ref">{r.transactionReference || r.deferredChargeReference || 'No reference yet'}</span>
      </>
    )
  },
  { key: 'date', header: 'Date', width: '96px', sortKey: 'date', render: (r) => <span className="fin-upd">{formatDay(r.createdAt)}</span> },
  {
    key: 'status',
    header: 'Status',
    width: 'minmax(0,1.1fr)',
    sortKey: 'status',
    render: (r) => (
      <span className="fin-stc">
        <span className={`chip ${STATUS_CHIP[r.status] || ''}`.trim()}>{STATUS_TEXT[r.status] || r.status}</span>
        {r.reversedAt && <span className="sub">on {formatDay(r.reversedAt)}</span>}
      </span>
    )
  }
];

export default function FinancialRecordsPage() {
  const { user } = useAuth();
  const viewer = FINANCE_VIEWERS[getRoleKey(user)] || FINANCE_VIEWERS.coordinator;
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [total, setTotal] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [params, setSearchParams] = useSearchParams();
  const { search, range, from: pickedFrom, to: pickedTo, settlementOption, status } = readFilters(params);
  const { from: dateFrom, to: dateTo } = rangeDays(range, pickedFrom, pickedTo);
  const filtering = Boolean(search || range || settlementOption || status);
  const dateError = dateFrom && dateTo && dateFrom > dateTo ? 'The “from” date must be on or before the “to” date.' : '';
  const [text, setText] = useState(search);

  const setParams = useCallback(
    (changes) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );
  const setRange = (value) => setParams(value === 'custom' ? { range: value, to: pickedTo || todayInCairo() } : { range: value, from: '', to: '' });
  const clearAll = () => {
    setText('');
    setParams({ search: '', range: '', from: '', to: '', settlementOption: '', status: '' });
  };

  useEffect(() => {
    const typed = text.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setParams({ search: typed }), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [text, search, setParams]);

  useEffect(() => {
    setText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  const query = { ...searchKey(search), dateFrom, dateTo, settlementOption, status };
  const queryKey = JSON.stringify(query);

  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    financialRecordsApi
      .list(JSON.parse(queryKey), { signal: controller.signal })
      .then((records) => setList({ status: 'ready', data: records, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [reloadKey, queryKey, dateError]);

  useEffect(() => {
    const controller = new AbortController();
    financialRecordsApi
      .list({}, { signal: controller.signal })
      .then((records) => setTotal(records.length))
      .catch(() => {});
    return () => controller.abort();
  }, [reloadKey]);

  // Every column sorts (newest first to start), then pages.
  const { sort, onSort, sortRows } = useSort('date', 'desc', ['date', 'amount']);
  const records = sortRows(dateError ? [] : list.data, {
    student: (r) => (r.student?.fullName || '~').toLowerCase(),
    amount: (r) => r.amount ?? 0,
    option: (r) => settlementText(r),
    date: (r) => (r.createdAt ? new Date(r.createdAt).getTime() : 0),
    status: (r) => STATUS_TEXT[r.status] || r.status || ''
  });
  // The shared list footer: Show 5/10/25/50 and the pages.
  const { pageRows, pager } = usePagedRows(records, { id: 'financialRecords', resetKey: queryKey + JSON.stringify(sort) });
  const ready = list.status === 'ready' && !dateError;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  useEffect(() => setExportError(''), [queryKey]);
  const exportBlocked = !ready ? '' : records.length === 0 ? 'No records are shown' : text.trim() !== search ? 'Wait for the search to finish' : '';
  const canExport = ready && !exportBlocked && !exporting;

  const exportPdf = async () => {
    setExporting(true);
    setExportError('');
    try {
      const blob = await financialRecordsApi.exportPdf(query);
      saveFile(blob, `extra-hours-financial-records-${todayInCairo()}.pdf`);
      setToast(`${records.length} ${records.length === 1 ? 'record' : 'records'} exported as a PDF.`);
    } catch (err) {
      setExportError(cleanMessage(err.message));
    } finally {
      setExporting(false);
    }
  };

  const openTo = (r) => ({ pathname: recordTo(viewer.base, r.id), search: params.toString() ? `?list=${encodeURIComponent(params.toString())}` : '' });

  return (
    <Shell
      path={[viewer.segment, 'HISTORY_AND_FINANCE', 'FINANCIAL_RECORDS']}
      help="Search, filter, then Export takes exactly the rows shown. Open a record to refund or cancel it."
    >
      <PageHead
        title="History & finance"
        subtitle="Extra-hours payments, deferred charges, refunds and cancellations"
        subInline
        actions={
          list.status !== 'unavailable' && (
            <span className="fin-exp">
              {exportBlocked && (
                <span className="why" id="fin-export-why">
                  <i className="ic ic-warn" aria-hidden="true" />
                  {exportBlocked}
                </span>
              )}
              <button type="button" className="btn" onClick={exportPdf} disabled={!canExport} aria-describedby={exportBlocked ? 'fin-export-why' : undefined}>
                <i className="ic ic-down" aria-hidden="true" />
                {exporting ? 'Preparing PDF…' : ready ? `Export ${records.length} shown (PDF)` : 'Export (PDF)'}
              </button>
            </span>
          )
        }
        tabs={<HistoryTabs base={viewer.base} current="finance" />}
      />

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

      {list.status !== 'error' && list.status !== 'unavailable' && (
        <section className="win s3" aria-label="Extra-hours financial records">
          <DefsToolbar
            search={{
              label: 'Search by student ID, request ID or reference',
              placeholder: 'Student ID, request ID or reference',
              value: text,
              onChange: setText
            }}
            filters={[
              rangeFilter({ range, from: pickedFrom, to: pickedTo, onChange: setRange, describe: describeRange }),
              {
                key: 'settlementOption',
                label: 'Settlement option',
                inline: true,
                value: settlementOption,
                options: SETTLEMENT_OPTIONS.map((o) => ({ value: o, label: OPTION_TEXT[o] || o })),
                onChange: (value) => setParams({ settlementOption: value })
              },
              {
                key: 'status',
                label: 'Status',
                inline: true,
                value: status,
                options: RECORD_STATUSES.map((x) => ({ value: x, label: STATUS_TEXT[x] || x })),
                onChange: (value) => setParams({ status: value })
              }
            ]}
            onClearAll={clearAll}
          >
            {range === 'custom' && (
              <RangeFields
                id="fin-range"
                from={pickedFrom}
                to={pickedTo}
                onFrom={(value) => setParams({ from: value })}
                onTo={(value) => setParams({ to: value })}
              />
            )}
          </DefsToolbar>
          {dateError && (
            <div className="win-b">
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>{dateError} Fix the dates to see results.</span>
              </div>
            </div>
          )}
          {ready && <ResultCaption shown={records.length} total={total ?? undefined} always={total != null} noun="records" />}
          <SortTable
            label="Extra-hours financial records"
            sort={sort}
            onSort={onSort}
            className="fin-table"
            columns={COLUMNS}
            rows={pageRows}
            getRowKey={(r) => r.id}
            getRowHref={openTo}
            getRowLabel={(r) => `Open the ${formatMoney(r.amount)} record of ${r.student?.fullName || 'a student'} from ${formatDate(r.createdAt)}`}
            loading={list.status === 'loading' && !dateError}
            emptyTitle={dateError ? 'Check the dates' : filtering ? 'No matches' : 'No records yet'}
            emptyMessage={
              dateError
                ? 'Fix the dates above to see the matching records.'
                : search
                  ? 'No record matches. A search needs the whole student ID, request ID or reference, not part of it.'
                  : filtering
                    ? 'No record matches these filters. Change them, or choose Clear all.'
                    : 'A record appears here when an advising student pays for extra hours or adds them to an installment.'
            }
          />
          {pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </section>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
