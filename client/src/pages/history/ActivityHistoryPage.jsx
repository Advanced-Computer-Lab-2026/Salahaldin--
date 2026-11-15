import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import ActivityHistoryTable from '../../components/ActivityHistoryTable.jsx';
import HistoryTabs from '../../components/HistoryTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { activityHistoryApi } from '../../services/activityHistoryApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import './ActivityHistoryPage.css';

// req 123 (Coordinator, Administrator): the automatically recorded history of schedule processing and reopening.
//   /coordinator/history, /admin/history                       every advising student ("History & finance")
//   /coordinator/people/:studentId/activity, /admin/...        one student, from their advising details tabs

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

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setHistory((prev) => ({ ...prev, status: 'loading', error: '' }));
    (isStudentView ? activityHistoryApi.forStudent(studentId, { signal }) : activityHistoryApi.all({ signal }))
      // activityHistoryApi already read the agreed shape (or threw); newest first is decided here, not by the server.
      .then((entries) => setHistory({ status: 'ready', data: newestFirst(entries), error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 501 = the endpoint is not built yet: explain it instead of offering a retry that cannot help.
        setHistory({ status: err.status === 501 ? 'unavailable' : 'error', data: [], error: err.message });
      });
    // The student's name and type, for the heading and their record tabs.
    if (isStudentView) {
      studentsApi
        .detail(studentId, { signal })
        .then(setStudent)
        .catch(() => setStudent(null));
    }
    return () => controller.abort();
  }, [isStudentView, studentId, reloadKey]);

  const entries = history.data;
  const processed = entries.filter((e) => e.action === 'Processed').length;
  const reopened = entries.filter((e) => e.action === 'Reopened').length;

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
        { label: 'ENTRIES', value: history.status === 'ready' ? `${entries.length}` : '–' },
        { label: 'PROCESSED', value: history.status === 'ready' ? `${processed}` : '–' },
        { label: 'REOPENED', value: history.status === 'ready' ? `${reopened}` : '–' }
      ]}
    >
      <PageHead
        title={isStudentView ? 'Schedule history' : 'History & finance'}
        subtitle={
          isStudentView
            ? [student?.fullName, student?.studentId, 'processing and reopening of this schedule'].filter(Boolean).join(' · ')
            : 'The automatically recorded processing and reopening of every advising student’s schedule.'
        }
      />
      {isStudentView ? <StudentRecordTabs studentId={studentId} current="activity" isAdvising /> : <HistoryTabs base={viewer.base} current="schedule" />}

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

      {history.status !== 'error' && (
        <Window
          title={isStudentView ? 'SCHEDULE_HISTORY.DB' : 'ALL_SCHEDULE_HISTORY.DB'}
          icon="file"
          bodyClassName="win-b col"
          footer={
            <span className="mut" aria-live="polite">
              {history.status === 'loading'
                ? 'Loading…'
                : history.status === 'ready'
                  ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} · ${processed} processed · ${reopened} reopened`
                  : 'Not available yet'}
            </span>
          }
        >
          <ActivityHistoryTable
            entries={entries}
            showStudent={!isStudentView}
            loading={history.status === 'loading'}
            emptyMessage={
              history.status === 'unavailable'
                ? 'Nothing to show until the server can list the history.'
                : isStudentView
                  ? 'This student’s schedule has not been processed or reopened yet.'
                  : 'No advising schedule has been processed or reopened yet.'
            }
          />
        </Window>
      )}
    </Shell>
  );
}
