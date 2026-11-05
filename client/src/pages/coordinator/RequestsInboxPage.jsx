import { useCallback, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import { advisorCell, courseCell, dateCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { removalRequestsApi } from '../../services/requestsApi.js';

/*
 * Coordinator "Requests inbox": advising requests that need a Coordinator decision.
 *   Course removals   req 65 list
 */

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1.1fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1.1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 1.2fr)', render: (r) => advisorCell(r.advisor) },
  { key: 'submitted', header: 'Submitted', width: '170px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) }
];

export default function RequestsInboxPage() {
  const [pending, setPending] = useState(0);
  const load = useCallback(
    (params, options) =>
      removalRequestsApi.list(params, options).then((data) => {
        setPending((data?.requests || []).filter((r) => r.status === 'Pending').length);
        return data;
      }),
    []
  );

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX']}
      showBack={false}
      navCounts={{ '/coordinator/inbox': pending }}
      tip="Every mandatory-course removal request an advisor sent, newest first."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${pending} pending` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Mandatory-course removal requests sent by advisors." />

      <ReviewList
        label="Mandatory-course removal requests"
        title="REMOVAL_REQUESTS.DB"
        noun={['request', 'requests']}
        load={load}
        rowsKey="requests"
        columns={COLUMNS}
        emptyAll={{ title: 'No removal requests', text: 'No advisor has asked to remove a mandatory course yet.' }}
      />
    </Shell>
  );
}
