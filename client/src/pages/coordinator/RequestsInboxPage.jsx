import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { courseCell, dayCell, nextCell, studentCell, cutLineCell } from '../../components/requests/requestCells.jsx';
import { removalRequestsApi } from '../../services/requestsApi.js';

const NEXT = { Pending: 'approve or reject removing this course.', Approved: 'Done.', Rejected: 'Done. The course stays mandatory.' };

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1fr)', render: (r) => courseCell(r.course) },
  {
    key: 'advisor',
    header: 'Requested by · reason',
    width: 'minmax(0, 1.2fr)',
    render: (r) => cutLineCell(r.advisor?.fullName || 'Unknown advisor', r.reason || 'No reason given')
  },
  { key: 'submitted', header: 'Submitted', width: '110px', render: (r) => dayCell(r.submittedAt) },
  { key: 'status', header: 'Status · next step', width: 'minmax(0, 1.3fr)', render: (r) => nextCell(r.status, NEXT[r.status], r.status === 'Pending') }
];

export default function RequestsInboxPage() {
  const navigate = useNavigate();
  const load = useCallback((params, options) => removalRequestsApi.list(params, options), []);
  const counts = useInboxCounts(0);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX']}
      showBack={false}
      help="Search by student ID, course code, or the advisor's name or GUC email. Filter by advisor, status or submission date. Open a row to see the whole request."
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors and students that need you" tabs={<InboxTabs current="removals" counts={counts} />} />

      <ReviewList
        idPrefix="inbox-removals"
        label="Course removal requests"
        title="Course removals"
        noun={['request', 'requests']}
        load={load}
        rowsKey="requests"
        statuses={['Pending', 'Approved', 'Rejected']}
        showAdvisorFilter
        filterOrder={['advisor', 'status', 'submitted']}
        pendingStatus="Pending"
        searchPlaceholder="Search by student ID, course code, or advisor name or email"
        columns={COLUMNS}
        onOpen={(r) => navigate(`/coordinator/inbox/removals/${r.id}`)}
        getRowLabel={(r) => `Open the removal request for ${r.course?.courseCode} of ${r.student?.fullName}`}
        emptyAll={{ title: 'No removal requests', text: 'No advisor has asked to remove a mandatory course yet.' }}
        noMatch="No request matches."
      />
    </Shell>
  );
}
