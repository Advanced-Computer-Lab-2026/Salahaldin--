import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { academicHistoryApi } from '../../services/academicHistoryApi.js';
import { normalizeHistory } from '../../utils/academicHistory.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { recordTo } from '../../components/RecordTabs.jsx';
import { EMPTY_TEXT, STAFF_COLUMNS } from './AcademicHistoryPage.jsx';
import './AcademicHistoryPage.css';
import './RecordsFolds.css';

// Every remaining course of one student, and nothing else (req: each shows its credit hours, prerequisites and
// offering season). Opened from the Records tab's "Remaining courses" button; Back returns there.
const PATHS = {
  advisor: ['ADVISOR', 'ADVISING_STUDENTS'],
  coordinator: ['COORDINATOR', 'PEOPLE']
};

const byPlan = (course) => `${String(course.semester ?? 99).padStart(2, '0')} ${course.code}`;

export default function RemainingCoursesPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const roleKey = getRoleKey(user);
  const recordsTo = recordTo(roleKey, studentId, 'records');
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    academicHistoryApi
      .get(studentId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data: normalizeHistory(data), error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const name = view.data?.student?.fullName || '';
  const rows = useMemo(() => [...(view.data?.remaining || [])].sort((a, b) => byPlan(a).localeCompare(byPlan(b))), [view.data]);

  return (
    <Shell path={[...(PATHS[roleKey] || PATHS.advisor), name || 'STUDENT', 'REMAINING_COURSES']} backTo={recordsTo}>
      <PageHead
        title={name ? `Remaining courses · ${name}` : 'Remaining courses'}
        subtitle={view.status === 'ready' ? `${rows.length} ${rows.length === 1 ? 'course' : 'courses'} · ${rows.reduce((sum, c) => sum + (c.hours || 0), 0)} h` : undefined}
      />

      {view.status === 'loading' && (
        <p className="px history-wait" role="status">
          Loading the remaining courses
          <span className="cur" />
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col history-gap">
            <b className="px">Could not load the remaining courses</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && (
        <DataTable
          label={name ? `${name}'s remaining courses` : 'Remaining courses'}
          className="history-table rf-table rf-remaining"
          columns={STAFF_COLUMNS.remaining.map(({ sortKey, ...column }) => column)}
          rows={rows}
          getRowKey={(course) => course.key}
          emptyTitle={EMPTY_TEXT.remaining[0]}
          emptyMessage={EMPTY_TEXT.remaining[1]}
        />
      )}
    </Shell>
  );
}
