import DataTable from './ui/DataTable.jsx';
import { dayCell, twoLineCell } from './requests/requestCells.jsx';

const ACTION_CHIP = { Processed: 'chip green', Reopened: 'chip amber' };

const STUDENT_COLUMN = {
  key: 'student',
  header: 'Student',
  width: 'minmax(0,1fr)',
  render: (e) => (
    <>
      <span className="nm">{e.student?.fullName || 'Unknown student'}</span>
      <span className="sub">{e.student?.studentId || 'No student ID'}</span>
    </>
  )
};

function details(e) {
  const version = e.scheduleVersion != null ? `Version ${e.scheduleVersion}` : null;
  if (e.action === 'Reopened')
    return (
      <>
        {e.reopeningReason || <span className="mut">No reason recorded</span>}
        {version && <span className="sub">{version}</span>}
      </>
    );
  return version ? `${version} of the schedule was processed.` : 'The schedule was processed.';
}

const COLUMNS = [
  {
    key: 'action',
    header: 'Action',
    width: '140px',
    render: (e) => <span className={ACTION_CHIP[e.action] || 'chip'}>{e.action}</span>
  },
  {
    key: 'staff',
    header: 'By',
    width: 'minmax(0,1.2fr)',
    render: (e) => twoLineCell(e.performedBy?.fullName || 'Unknown staff member', e.performedBy?.gucEmail)
  },
  { key: 'details', header: 'Details', width: 'minmax(0,1.6fr)', render: details }
];

const WHEN = { key: 'date', header: 'When', width: '100px', render: (e) => <span className="ah-upd">{dayCell(e.date)}</span> };

export default function ActivityHistoryTable({ entries, showStudent = false, loading = false, emptyTitle = 'No history yet', emptyMessage }) {
  return (
    <DataTable
      label="Schedule processing and reopening history"
      className="activity-table"
      columns={showStudent ? [WHEN, STUDENT_COLUMN, ...COLUMNS] : [WHEN, ...COLUMNS]}
      rows={entries}
      getRowKey={(e) => e._id}
      loading={loading}
      emptyTitle={emptyTitle}
      emptyMessage={emptyMessage || 'Entries appear here automatically when a schedule is processed or reopened.'}
    />
  );
}
