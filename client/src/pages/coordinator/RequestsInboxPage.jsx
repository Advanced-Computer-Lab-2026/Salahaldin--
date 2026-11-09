import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import { advisorCell, courseCell, dateCell, reasonCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { removalRequestsApi } from '../../services/requestsApi.js';

/*
 * Coordinator "Requests inbox": advising requests that need a Coordinator decision.
 *   Course removals   req 65 list, 66 search by student ID, course code, advisor name or GUC email,
 *                     67 filter by advisor, status and submission date, 68 open a request from the results
 */

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 0.9fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 1.4fr)', render: (r) => advisorCell(r.advisor) },
  { key: 'reason', header: 'Reason', width: 'minmax(0, 1.3fr)', render: (r) => reasonCell(r.reason) },
  { key: 'submitted', header: 'Submitted', width: '150px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) }
];

export default function RequestsInboxPage() {
  const navigate = useNavigate();
  const [pending, setPending] = useState(0);
  const [countKey, setCountKey] = useState(0);
  const load = useCallback((params, options) => removalRequestsApi.list(params, options), []);

  // The waiting count is for every request, whatever is typed in the search box.
  useEffect(() => {
    const controller = new AbortController();
    removalRequestsApi
      .list({}, { signal: controller.signal })
      .then((data) => setPending((data?.requests || []).filter((r) => r.status === 'Pending').length))
      .catch(() => {});
    return () => controller.abort();
  }, [countKey]);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX']}
      showBack={false}
      navCounts={{ '/coordinator/inbox': pending }}
      tip="Search by student ID, course code, or the advisor's name or GUC email. Filter by advisor, status or submission date. Open a row to see the whole request."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${pending} pending` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Mandatory-course removal requests sent by advisors." />

      <ReviewList
        idPrefix="inbox-removals"
        label="Mandatory-course removal requests"
        title="REMOVAL_REQUESTS.DB"
        noun={['request', 'requests']}
        load={load}
        rowsKey="requests"
        statuses={['Pending', 'Approved', 'Rejected']}
        showAdvisorFilter
        searchPlaceholder="Student ID (64-12345), course code (CSEN 501), advisor name or GUC email"
        columns={COLUMNS}
        onOpen={(r) => navigate(`/coordinator/inbox/removals/${r.id}`)}
        getRowLabel={(r) => `Open the removal request for ${r.course?.courseCode} of ${r.student?.fullName}`}
        emptyAll={{ title: 'No removal requests', text: 'No advisor has asked to remove a mandatory course yet.' }}
        onRefresh={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
