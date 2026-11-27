import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import RangeFields from '../../components/ui/RangeFields.jsx';
import ActivityHistoryTable, { HISTORY_SORTERS } from '../../components/ActivityHistoryTable.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { SEARCH_MAX, activityHistoryApi } from '../../services/activityHistoryApi.js';
import { saveFile } from '../../utils/saveFile.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDate } from '../../utils/formatDate.js';
import { rangeDays, rangeFilter, readDay, readRange, todayInCairo } from '../../utils/dateRange.js';
import './ActivityHistoryPage.css';

const ACTIONS = ['Processed', 'Reopened'];
const SEARCH_DELAY = 300;
const readFilters = (params) => {
  const action = params.get('action') || '';
  return {
    search: (params.get('search') || '').trim().slice(0, SEARCH_MAX),
    action: ACTIONS.includes(action) ? action : '',
    range: readRange(params.get('range')),
    from: readDay(params.get('from')),
    to: readDay(params.get('to'))
  };
};

const newestFirst = (entries) => [...entries].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
const entriesText = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
export const describeRange = (from, to) =>
  from && to ? `${formatDate(from)} to ${formatDate(to)}` : from ? `from ${formatDate(from)}` : to ? `to ${formatDate(to)}` : 'Custom range';

const VIEWERS = {
  coordinator: { segment: 'COORDINATOR', base: '/coordinator/history' },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/history' }
};

export function useScheduleHistory(studentId, studentCode) {
  const isStudentView = Boolean(studentId);
  const [history, setHistory] = useState({ status: 'loading', data: [], error: '' });
  const [total, setTotal] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const { search, action, range, from: pickedFrom, to: pickedTo } = readFilters(searchParams);
  const { from, to } = rangeDays(range, pickedFrom, pickedTo);
  const filtered = Boolean(search || action || range);
  const [searchText, setSearchText] = useState(search);
  const dateError = from && to && from > to ? 'The “from” date must be on or before the “to” date.' : '';

  const setFilters = useCallback(
    (changes) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );
  const clearFilters = () => {
    setSearchText('');
    setFilters({ search: '', action: '', range: '', from: '', to: '' });
  };
  const setRange = (value) => setFilters(value === 'custom' ? { range: value, to: pickedTo || todayInCairo() } : { range: value, from: '', to: '' });

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setFilters({ search: typed }), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setFilters]);

  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    const signal = controller.signal;
    const filters = { search, action, from, to };
    setHistory((prev) => ({ ...prev, status: 'loading', error: '' }));
    (isStudentView ? activityHistoryApi.forStudent(studentId, filters, { signal }) : activityHistoryApi.all(filters, { signal }))
      .then((entries) => setHistory({ status: 'ready', data: newestFirst(entries), error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setHistory({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [isStudentView, studentId, reloadKey, search, action, from, to, dateError]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    (isStudentView ? activityHistoryApi.forStudent(studentId, {}, { signal }) : activityHistoryApi.all({}, { signal }))
      .then((entries) => setTotal(entries.length))
      .catch(() => {});
    return () => controller.abort();
  }, [isStudentView, studentId, reloadKey]);

  const entries = dateError ? [] : history.data;
  const ready = history.status === 'ready' && !dateError;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  useEffect(() => setExportError(''), [search, action, from, to]);
  const searchPending = searchText.trim() !== search;
  const exportBlocked = !ready ? '' : entries.length === 0 ? 'No entries are shown' : searchPending ? 'Wait for the search to finish' : '';
  const canExport = ready && !exportBlocked && !exporting;

  const exportPdf = async () => {
    setExporting(true);
    setExportError('');
    try {
      const blob = await activityHistoryApi.exportPdf({ search, action, from, to }, isStudentView ? studentId : undefined);
      const who = isStudentView && studentCode ? `-${studentCode}` : '';
      saveFile(blob, `schedule-activity-history${who}-${todayInCairo()}.pdf`);
      setToast(`${entriesText(entries.length)} exported as a PDF.`);
    } catch (err) {
      setExportError(cleanMessage(err.message));
    } finally {
      setExporting(false);
    }
  };

  return {
    isStudentView,
    history,
    entries,
    total,
    ready,
    filtered,
    dateError,
    searchText,
    setSearchText,
    action,
    range,
    from: pickedFrom,
    to: pickedTo,
    setFilters,
    setRange,
    clearFilters,
    retry: () => setReloadKey((k) => k + 1),
    exportPdf,
    exporting,
    exportBlocked,
    canExport,
    exportError,
    toast,
    closeToast
  };
}

export function ExportHistoryButton({ h }) {
  if (h.history.status === 'unavailable') return null;
  return (
    <span className="ah-exp">
      {h.exportBlocked && (
        <span className="why" id="history-export-why">
          <i className="ic ic-warn" aria-hidden="true" />
          {h.exportBlocked}
        </span>
      )}
      <button type="button" className="btn" onClick={h.exportPdf} disabled={!h.canExport} aria-describedby={h.exportBlocked ? 'history-export-why' : undefined}>
        <i className="ic ic-down" aria-hidden="true" />
        {h.exporting ? 'Preparing PDF…' : h.ready ? `Export ${h.entries.length} shown (PDF)` : 'Export (PDF)'}
      </button>
    </span>
  );
}

export function ScheduleHistoryWindow({ h }) {
  // The shared list footer: Show 5/10/25/50 and the pages. Export still takes every matching entry.
  const { sort, onSort, sortRows } = useSort('date', 'desc', ['date']);
  const sortedEntries = sortRows(h.entries, HISTORY_SORTERS);
  const { pageRows, pager } = usePagedRows(sortedEntries, {
    id: 'scheduleHistory',
    resetKey: JSON.stringify([h.searchText, h.action, h.range, h.from, h.to, sort])
  });
  return (
    <>
      {h.exportError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col activity-alert">
            <b className="px">Could not export the history</b>
            <span>{h.exportError}</span>
            <span>The list below is still correct.</span>
          </div>
        </div>
      )}

      {h.history.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col activity-alert">
            <b className="px">Could not load the history</b>
            <span>{h.history.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={h.retry}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {h.history.status === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div>The schedule history is not available yet: the server cannot list it yet. It will appear here once it can.</div>
        </div>
      )}

      {h.history.status !== 'error' && h.history.status !== 'unavailable' && (
        <section className="win s3" aria-label={h.isStudentView ? 'Schedule history' : 'All schedule history'}>
          <DefsToolbar
            search={{
              label: h.isStudentView ? 'Search by staff name or GUC email' : 'Search by student ID, or staff name or GUC email',
              placeholder: h.isStudentView ? 'Staff name or GUC email' : 'Student ID, or staff name or email',
              value: h.searchText,
              onChange: (value) => h.setSearchText(value.slice(0, SEARCH_MAX))
            }}
            filters={[
              {
                key: 'action',
                label: 'Action',
                inline: true,
                value: h.action,
                options: ACTIONS.map((a) => ({ value: a, label: a })),
                onChange: (value) => h.setFilters({ action: value })
              },
              rangeFilter({ range: h.range, from: h.from, to: h.to, onChange: h.setRange, describe: describeRange })
            ]}
            onClearAll={h.clearFilters}
          >
            {h.range === 'custom' && (
              <RangeFields
                id="history-range"
                from={h.from}
                to={h.to}
                onFrom={(value) => h.setFilters({ from: value })}
                onTo={(value) => h.setFilters({ to: value })}
              />
            )}
          </DefsToolbar>
          {h.dateError && (
            <div className="win-b">
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>{h.dateError} Fix the dates to see results.</span>
              </div>
            </div>
          )}
          {h.ready && (
            <ResultCaption
              shown={h.entries.length}
              total={h.total ?? undefined}
              always={h.total != null}
              noun={h.entries.length === 1 && h.total == null ? 'entry' : 'entries'}
            />
          )}
          <ActivityHistoryTable
            entries={pageRows}
            sort={sort}
            onSort={onSort}
            showStudent={!h.isStudentView}
            loading={h.history.status === 'loading' && !h.dateError}
            emptyTitle={h.dateError ? 'Check the dates' : h.filtered ? 'No matches' : 'No history yet'}
            emptyMessage={
              h.dateError
                ? 'Fix the dates above to see the matching entries.'
                : h.filtered
                  ? 'No entries match these filters. Change them, or choose Clear all to see the whole history.'
                  : h.isStudentView
                    ? 'This student’s schedule has not been processed or reopened yet.'
                    : 'No advising schedule has been processed or reopened yet.'
            }
          />
          {pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function ScheduleHistorySection({ studentId, studentCode }) {
  const h = useScheduleHistory(studentId, studentCode);
  return (
    <>
      <PageHead actions={<ExportHistoryButton h={h} />} />
      <ScheduleHistoryWindow h={h} />
      <Toast message={h.toast} onClose={h.closeToast} />
    </>
  );
}

export default function ActivityHistoryPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const h = useScheduleHistory(null);

  return (
    <Shell path={[viewer.segment, 'HISTORY_AND_FINANCE', 'SCHEDULE_HISTORY']} help="Search, filter, then Export takes exactly the rows shown.">
      <PageHead
        title="History & finance"
        subtitle="Every schedule processed or reopened, recorded automatically"
        subInline
        actions={<ExportHistoryButton h={h} />}
        tabs={<HistoryTabs base={viewer.base} current="schedule" />}
      />
      <ScheduleHistoryWindow h={h} />
      <Toast message={h.toast} onClose={h.closeToast} />
    </Shell>
  );
}
