import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import ActivityHistoryTable from '../../components/ActivityHistoryTable.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { SEARCH_MAX, activityHistoryApi } from '../../services/activityHistoryApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { saveFile } from '../../utils/saveFile.js';
import './ActivityHistoryPage.css';

// req 123 (Coordinator, Administrator): the automatically recorded history of schedule processing and reopening,
// filtered by action and date range (req 124), searched by student ID or staff name or GUC email (req 125) and
// exported as a PDF of what is shown (req 126).
//   /coordinator/history, /admin/history                       every advising student ("History & finance")
//   /coordinator/people/:studentId/activity, /admin/...        one student, from their advising details tabs

// req 124: filter by action and by a date range; req 125: search by student ID or staff name or GUC email. They live
// in the address (?search=&action=&from=&to=), so Back, a reload or a shared link keeps them, and the server does the
// filtering. A value the page does not offer (typed into the address) is ignored rather than sent.
const ACTIONS = ['Processed', 'Reopened'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SEARCH_DELAY = 300; // search a moment after the last key press, not on every letter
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

// Newest first by date, as the page promises. Entries without a date go last.
const newestFirst = (entries) => [...entries].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

const VIEWERS = {
  coordinator: { segment: 'COORDINATOR', base: '/coordinator/history', peopleTo: (id) => `/coordinator/people/${id}/advising` },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/history', peopleTo: (id) => `/admin/people/${id}/advising` }
};

export default function ActivityHistoryPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const isStudentView = Boolean(studentId);

  const [history, setHistory] = useState({ status: 'loading', data: [], error: '' });
  const [student, setStudent] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [searchParams, setSearchParams] = useSearchParams();
  const { search, action, from, to } = readFilters(searchParams);
  const filtered = Boolean(search || action || from || to);
  const [searchText, setSearchText] = useState(search);
  const dateError = from && to && from > to ? 'The "from" date must be on or before the "to" date.' : '';

  // One address update for any number of filters, so two quick changes never overwrite each other.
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

  // req 125: the typed text becomes ?search= after a short pause; Enter searches at once and Esc clears it.
  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setFilters({ search: typed }), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setFilters]);

  // Keep the box in step when the address changes from outside (Back, Clear filters).
  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  const searchNow = (event) => {
    event.preventDefault();
    setFilters({ search: searchText.trim() });
  };
  const onSearchKey = (event) => {
    if (event.key !== 'Escape' || (!searchText && !search)) return;
    event.preventDefault();
    setSearchText('');
    setFilters({ search: '' });
  };

  // The student's name and type, for the heading and their record tabs. Not reloaded when the filters change.
  useEffect(() => {
    if (!isStudentView) return undefined;
    const controller = new AbortController();
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then(setStudent)
      .catch(() => setStudent(null));
    return () => controller.abort();
  }, [isStudentView, studentId]);

  useEffect(() => {
    // A reversed range cannot match anything: say so at the dates instead of asking the server.
    if (dateError) return undefined;
    const controller = new AbortController();
    const signal = controller.signal;
    const filters = { search, action, from, to };
    setHistory((prev) => ({ ...prev, status: 'loading', error: '' }));
    (isStudentView ? activityHistoryApi.forStudent(studentId, filters, { signal }) : activityHistoryApi.all(filters, { signal }))
      // activityHistoryApi already read the agreed shape (or threw); newest first is decided here, not by the server.
      .then((entries) => setHistory({ status: 'ready', data: newestFirst(entries), error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 501 = the endpoint is not built yet: explain it instead of offering a retry that cannot help.
        setHistory({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [isStudentView, studentId, reloadKey, search, action, from, to, dateError]);

  // Nothing is shown for a reversed range: the old list would look like the answer to it.
  const entries = dateError ? [] : history.data;
  const ready = history.status === 'ready' && !dateError;
  const processed = entries.filter((e) => e.action === 'Processed').length;
  const reopened = entries.filter((e) => e.action === 'Reopened').length;

  // req 126: export what the page shows, as a PDF: the same filters and search, for this student when on their tab.
  // Only once the list is loaded and matches the box: while a typed search has not been applied yet, the PDF would
  // differ from the list on screen.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  useEffect(() => setExportError(''), [search, action, from, to]); // an old failure is not about the new list
  const searchPending = searchText.trim() !== search;
  const exportBlocked = !ready
    ? ''
    : entries.length === 0
      ? 'Nothing to export: no entries are shown.'
      : searchPending
        ? 'Wait for the search to finish.'
        : '';
  const canExport = ready && !exportBlocked && !exporting;

  const exportPdf = async () => {
    setExporting(true);
    setExportError('');
    try {
      const blob = await activityHistoryApi.exportPdf({ search, action, from, to }, isStudentView ? studentId : undefined);
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()); // 2026-11-15
      const who = isStudentView && student?.studentId ? `-${student.studentId}` : '';
      saveFile(blob, `schedule-activity-history${who}-${today}.pdf`);
      setToast(`The ${filtered ? 'filtered ' : ''}history was exported as a PDF (${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}).`);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Shell
      path={isStudentView ? [viewer.segment, 'PEOPLE', 'SCHEDULE_HISTORY'] : [viewer.segment, 'HISTORY']}
      backTo={isStudentView ? viewer.peopleTo(studentId) : undefined}
      tip={
        isStudentView
          ? 'Every time this student’s schedule was processed or reopened, with who did it and why.'
          : 'Every processing and reopening of an advising schedule, recorded automatically, newest first.'
      }
      keybar={[
        { label: filtered ? 'MATCHING' : 'ENTRIES', value: ready ? `${entries.length}` : '–' },
        { label: 'PROCESSED', value: ready ? `${processed}` : '–' },
        { label: 'REOPENED', value: ready ? `${reopened}` : '–' }
      ]}
    >
      <PageHead
        title={isStudentView ? 'Schedule history' : 'History & finance'}
        subtitle={
          isStudentView
            ? [student?.fullName, student?.studentId, 'processing and reopening of this schedule'].filter(Boolean).join(' · ')
            : 'The automatically recorded processing and reopening of every advising student’s schedule.'
        }
        actions={
          history.status !== 'unavailable' && (
            <div className="col" style={{ gap: 6, alignItems: 'flex-end' }}>
              <button type="button" className="btn pri" onClick={exportPdf} disabled={!canExport}>
                <i className="ic ic-down" aria-hidden="true" />
                {exporting ? 'Preparing PDF…' : filtered ? 'Export shown entries' : 'Export PDF'}
              </button>
              {exportBlocked && <span className="help">{exportBlocked}</span>}
            </div>
          )
        }
      />
      {isStudentView ? <StudentRecordTabs studentId={studentId} current="activity" isAdvising /> : <HistoryTabs base={viewer.base} current="schedule" />}

      {exportError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not export the history</b>
            <span>{exportError}</span>
            <span>The list below is still correct.</span>
          </div>
        </div>
      )}

      {history.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the history</b>
            <span>{history.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {history.status === 'unavailable' && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div>The schedule history is not available yet: the server cannot list it yet. It will appear here once it can.</div>
        </div>
      )}

      {history.status !== 'unavailable' && (
        <Window title="Search and filters" icon="search">
          <form className="col" role="search" aria-label="Search and filter the schedule history" onSubmit={searchNow}>
            <Field
              id="history-search"
              label="Search"
              type="search"
              value={searchText}
              maxLength={SEARCH_MAX}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={onSearchKey}
              placeholder={isStudentView ? 'Staff name or GUC email' : 'Student ID, or staff name or GUC email'}
              help="Part of it is enough. Results update as you type. Enter searches now, Esc clears."
              autoComplete="off"
            />
            <div className="activity-filters">
              <Field id="history-action" label="Action" as="select" value={action} onChange={(event) => setFilters({ action: event.target.value })}>
                <option value="">All actions</option>
                {ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Field>
              <Field
                id="history-from"
                label="From"
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => setFilters({ from: event.target.value })}
                error={dateError}
              />
              <Field
                id="history-to"
                label="To"
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => setFilters({ to: event.target.value })}
                help="Both days are included."
              />
              <button type="button" className="btn" onClick={clearFilters} disabled={!filtered}>
                <i className="ic ic-x" aria-hidden="true" />
                Clear filters
              </button>
            </div>
          </form>
        </Window>
      )}

      {history.status !== 'error' && (
        <Window
          title={isStudentView ? 'SCHEDULE_HISTORY.DB' : 'ALL_SCHEDULE_HISTORY.DB'}
          icon="file"
          bodyClassName="win-b col"
          footer={
            <span className="mut" aria-live="polite">
              {dateError
                ? 'No results until the dates are fixed'
                : history.status === 'loading'
                  ? 'Loading…'
                  : history.status === 'ready'
                    ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}${filtered ? (entries.length === 1 ? ' matches' : ' match') : ''} · ${processed} processed · ${reopened} reopened`
                    : 'Not available yet'}
            </span>
          }
        >
          <ActivityHistoryTable
            entries={entries}
            showStudent={!isStudentView}
            loading={history.status === 'loading' && !dateError}
            emptyTitle={dateError ? 'Check the dates' : filtered ? 'No matches' : 'No history yet'}
            emptyMessage={
              history.status === 'unavailable'
                ? 'Nothing to show until the server can list the history.'
                : dateError
                  ? 'Fix the dates above to see the matching entries.'
                  : filtered
                    ? 'No entries match these filters. Change them, or choose Clear filters to see the whole history.'
                    : isStudentView
                      ? 'This student’s schedule has not been processed or reopened yet.'
                      : 'No advising schedule has been processed or reopened yet.'
            }
          />
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
