import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { courseCell, dayCell, nextCell, studentCell } from '../../components/requests/requestCells.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';

const NEXT = { Pending: 'approve or reject, with a note.', Approved: 'The plan can use an exit exam.', Rejected: 'The course must be placed in a term.' };

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 0.9fr)', render: (r) => r.advisor?.fullName || <span className="mut">Unknown advisor</span> },
  { key: 'submitted', header: 'Submitted', width: '110px', render: (r) => dayCell(r.submittedAt) },
  { key: 'status', header: 'Status · next step', width: 'minmax(0, 1.3fr)', render: (r) => nextCell(r.status, NEXT[r.status], r.status === 'Pending') }
];

export default function ExitExamInboxPage() {
  const navigate = useNavigate();
  const load = useCallback((params, options) => exitExamsApi.list(params, options), []);
  const counts = useInboxCounts(0);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXIT_EXAMS']}
      showBack={false}
      help="Approve an exit exam only when the course cannot be placed in the next Winter, Spring or Summer term. Open a row to decide."
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors and students that need you" tabs={<InboxTabs current="exitExams" counts={counts} />} />

      <ReviewList
        idPrefix="inbox-exit-exams"
        label="Exit-exam requests"
        title="Exit exams"
        noun={['request', 'requests']}
        load={load}
        rowsKey="requests"
        statuses={['Pending', 'Approved', 'Rejected']}
        showAdvisorFilter
        filterOrder={['status', 'advisor']}
        pendingStatus="Pending"
        searchPlaceholder="Student ID, name or course code"
        caption="Pending first, then newest"
        columns={COLUMNS}
        onOpen={(r) => navigate(`/coordinator/inbox/exit-exams/${r.id}`)}
        getRowLabel={(r) => `Open the exit-exam request for ${r.student?.fullName}`}
        emptyAll={{ title: 'No exit-exam requests', text: 'No advisor has asked for an exit exam yet.' }}
        noMatch="No exit-exam request matches."
      />
    </Shell>
  );
}
