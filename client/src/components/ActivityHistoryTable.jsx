import DataTable from './ui/DataTable.jsx';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../config/navigation.js';
import { formatDateTime } from '../utils/formatDate.js';

// req 123: the processing and reopening history of advising schedules. Used by the global history page
// (every advising student) and a student's "Schedule history" tab (that student only, without the student column).
//
// <ActivityHistoryTable entries={entries} showStudent loading={...} emptyMessage="..." />
// entries: GET /api/activityHistory or /api/activityHistory/:studentId (see services/activityHistoryApi.js)

// THEME 8: Processed is a done state (green), Reopened an in-progress one (blue).
const ACTION_CHIP = { Processed: 'green', Reopened: 'blue' };

const STUDENT_COLUMN = {
  key: 'student',
  header: 'Student',
  width: 'minmax(0,1fr)',
  render: (e) => (
    <>
      {e.student?.studentId || '—'}
      <span className="sub">{e.student?.fullName || 'Unknown student'}</span>
    </>
  )
};

const COLUMNS = [
  {
    key: 'action',
    header: 'Action',
    width: '140px',
    render: (e) => <span className={`chip ${ACTION_CHIP[e.action] || ''}`.trim()}>{e.action}</span>
  },
  { key: 'version', header: 'Version', width: '90px', render: (e) => (e.scheduleVersion ?? '—') },
  {
    key: 'staff',
    header: 'Done by',
    width: 'minmax(0,1.4fr)',
    render: (e) => {
      const roleKey = getRoleKey(e.performedBy);
      return (
        <span className="col" style={{ gap: 4 }}>
          <span>{e.performedBy?.fullName || 'Unknown staff member'}</span>
          {e.performedBy?.gucEmail && <span className="sub">{e.performedBy.gucEmail}</span>}
          {roleKey && (
            <span className={`chip plain ${ROLE_CHIPS[roleKey] || ''}`.trim()} style={{ alignSelf: 'flex-start' }}>
              {ROLE_LABELS[roleKey]}
            </span>
          )}
        </span>
      );
    }
  },
  { key: 'date', header: 'Date and time', width: '200px', render: (e) => (e.date ? formatDateTime(e.date) : '—') },
  {
    key: 'reason',
    header: 'Reopening reason',
    width: 'minmax(0,1.4fr)',
    // Only a reopening has a reason (ScheduleActivityHistory.reopeningReason).
    render: (e) => (e.action === 'Reopened' ? e.reopeningReason || <span className="mut">No reason recorded</span> : <span className="mut">—</span>)
  }
];

export default function ActivityHistoryTable({ entries, showStudent = false, loading = false, emptyMessage }) {
  return (
    <DataTable
      label="Schedule processing and reopening history"
      className="activity-table"
      columns={showStudent ? [STUDENT_COLUMN, ...COLUMNS] : COLUMNS}
      rows={entries}
      getRowKey={(e) => e._id}
      loading={loading}
      emptyTitle="No history yet"
      emptyMessage={emptyMessage || 'Entries appear here automatically when a schedule is processed or reopened.'}
    />
  );
}
