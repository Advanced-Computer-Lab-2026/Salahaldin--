import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ActivityHistoryTable from '../../components/ActivityHistoryTable.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { SEARCH_MAX, activityHistoryApi } from '../../services/activityHistoryApi.js';
import { saveFile } from '../../utils/saveFile.js';
import './ActivityHistoryPage.css';

const ACTIONS = ['Processed', 'Reopened'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SEARCH_DELAY = 300;
const readFilters = (params) => {
  const action = params.get('action') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  return {
    search: (params.get('search') || '').trim().slice(0, SEARCH_MAX),
    action: ACTIONS.includes(action) ? action : '',
    from: DAY.test(from) ? from : '',
    to: DAY.test(to) ? to : ''
  };
};

const newestFirst = (entries) => [...entries].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

const VIEWERS = {
  coordinator: { segment: 'COORDINATOR', base: '/coordinator/history' },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/history' }
};

export function useScheduleHistory(studentId, studentCode) {
  const isStudentView = Boolean(studentId);
  const [history, setHistory] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const { search, action, from, to } = readFilters(searchParams);
  const filtered = Boolean(search || action || from || to);
  const [searchText, setSearchText] = useState(search);
  const dateError = from && to && from > to ? 'The "from" date must be on or before the "to" date.' : '';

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
    setFilters({ search: '', action: '', from: '', to: '' });
  };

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
        setHistory({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [isStudentView, studentId, reloadKey, search, action, from, to, dateError]);

  const entries = dateError ? [] : history.data;
  const ready = history.status === 'ready' && !dateError;
  const processed = entries.filter((e) => e.action === 'Processed').length;
  const reopened = entries.filter((e) => e.action === 'Reopened').length;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  useEffect(() => setExportError(''), [search, action, from, to]);
  const searchPending = searchText.trim() !== search;
  const exportBlocked = !ready ? '' : entries.length === 0 ? 'Nothing to export: no entries are shown' : searchPending ? 'Wait for the search to finish' : '';
  const canExport = ready && !exportBlocked && !exporting;

  const exportPdf = async () => {
    setExporting(true);
    setExportError('');
    try {
      const blob = await activityHistoryApi.exportPdf({ search, action, from, to }, isStudentView ? studentId : undefined);
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
      const who = isStudentView && studentCode ? `-${studentCode}` : '';
      saveFile(blob, `schedule-activity-history${who}-${today}.pdf`);
      setToast(`The ${filtered ? 'filtered ' : ''}history was exported as a PDF (${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}).`);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const summary = ready ? [processed ? `${processed} processed` : null, reopened ? `${reopened} reopened` : null].filter(Boolean).join(' · ') : '';

  return {
    isStudentView,
    history,
    entries,
    ready,
    filtered,
    dateError,
    summary,
    searchText,
    setSearchText,
    action,
    from,
    to,
    setFilters,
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

export function ExportHistoryButton({ h, main = true }) {
  if (h.history.status === 'unavailable') return null;
  return (
    <>
      {h.exportBlocked && <ReasonBox id="history-export-why">{h.exportBlocked}</ReasonBox>}
      <button
        type="button"
        className={main ? 'btn pri' : 'btn'}
        onClick={h.exportPdf}
        disabled={!h.canExport}
        aria-describedby={h.exportBlocked ? 'history-export-why' : undefined}
      >
        <i className="ic ic-down" aria-hidden="true" />
        {h.exporting ? 'Preparing PDF…' : h.filtered ? 'Export shown entries' : 'Export PDF'}
      </button>
    </>
  );
}

export function ScheduleHistoryWindow({ h }) {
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
                <i className="ic ic-clock" aria-hidden="true" />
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
        <Window label={h.isStudentView ? 'Schedule history' : 'All schedule history'} bodyClassName={null}>
          <FilterBar
            id={h.isStudentView ? 'history-student' : 'history-all'}
            search={{
              label: h.isStudentView ? 'Search by staff name or GUC email' : 'Search by student ID, or staff name or GUC email',
              placeholder: h.isStudentView ? 'Search by staff name or GUC email (part is enough)' : 'Search by student ID, or staff name or GUC email',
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
              { key: 'from', label: 'From', type: 'date', value: h.from, max: h.to || undefined, onChange: (value) => h.setFilters({ from: value }) },
              { key: 'to', label: 'To (included)', type: 'date', value: h.to, min: h.from || undefined, onChange: (value) => h.setFilters({ to: value }) }
            ]}
            onClearAll={h.clearFilters}
          />
          {h.dateError && (
            <div className="win-b">
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>{h.dateError} Fix the dates to see results.</span>
              </div>
            </div>
          )}
          {h.ready && <ResultCaption shown={h.entries.length} noun={h.entries.length === 1 ? 'entry' : 'entries'} extra={h.summary || null} />}
          <ActivityHistoryTable
            entries={h.entries}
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
        </Window>
      )}
    </>
  );
}

export function ScheduleHistorySection({ studentId, studentCode }) {
  const h = useScheduleHistory(studentId, studentCode);
  return (
    <>
      <PageHead actions={<ExportHistoryButton h={h} main={false} />} />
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
    <Shell path={[viewer.segment, 'HISTORY']} help="Every processing and reopening of an advising schedule, recorded automatically, newest first.">
      <PageHead
        title="History & finance"
        subtitle="The automatically recorded processing and reopening of every advising student’s schedule."
        actions={<ExportHistoryButton h={h} />}
      />
      <HistoryTabs base={viewer.base} current="schedule" />
      <ScheduleHistoryWindow h={h} />
      <Toast message={h.toast} onClose={h.closeToast} />
    </Shell>
  );
}
