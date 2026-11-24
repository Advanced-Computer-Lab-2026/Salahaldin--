import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { advisorCell, courseCell, dateCell, reasonCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';

/*
 * Coordinator "Requests inbox", Exit exams tab (req 109): every exit-exam request an Advisor sent, newest first.
 * Search by student ID, course code, or the Advisor's name or GUC email; filter by Advisor, status and submission
 * date. Opening a row shows the whole request, where a Pending one is approved or rejected with a note.
 */

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 0.9fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Failed course', width: 'minmax(0, 1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 1.3fr)', render: (r) => advisorCell(r.advisor) },
  { key: 'reason', header: 'Why it cannot be placed', width: 'minmax(0, 1.4fr)', render: (r) => reasonCell(r.justification) },
  { key: 'submitted', header: 'Submitted', width: '150px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) }
];

export default function ExitExamInboxPage() {
  const navigate = useNavigate();
  const [countKey, setCountKey] = useState(0);
  const load = useCallback((params, options) => exitExamsApi.list(params, options), []);
  const counts = useInboxCounts(countKey);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXIT_EXAMS']}
      showBack={false}
      navCounts={{ '/coordinator/inbox': total }}
      tip="Approve an exit exam only when the course cannot be placed in the next Winter, Spring or Summer term. Open a row to decide."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${counts.exitExams} pending` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors that need a coordinator's decision." />
      <InboxTabs current="exitExams" counts={counts} />

      <ReviewList
        idPrefix="inbox-exit-exams"
        label="Exit-exam requests"
        title="EXIT_EXAM_REQUESTS.DB"
        noun={['request', 'requests']}
        load={load}
        rowsKey="requests"
        statuses={['Pending', 'Approved', 'Rejected']}
        showAdvisorFilter
        searchPlaceholder="Student ID (50-11111), course code (CSEN 603), advisor name or GUC email"
        columns={COLUMNS}
        onOpen={(r) => navigate(`/coordinator/inbox/exit-exams/${r.id}`)}
        getRowLabel={(r) => `Open the exit-exam request for ${r.course?.courseCode} of ${r.student?.fullName}`}
        emptyAll={{ title: 'No exit-exam requests', text: 'No advisor has requested an exit exam yet.' }}
        onRefresh={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
