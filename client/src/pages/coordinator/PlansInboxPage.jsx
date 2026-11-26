import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { dayCell, nextCell, studentCell, twoLineCell } from '../../components/requests/requestCells.jsx';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';

const NEXT = { Submitted: 'accept or reject, with a note.', Accepted: 'The student can see it.' };

export function planSummary(plan) {
  const terms = plan.terms || [];
  const main = terms.length === 0 ? 'No term yet' : `${terms.length} ${terms.length === 1 ? 'term' : 'terms'}`;
  const hours = (plan.totalHours || 0) + (plan.exitExamCourse?.creditHours || 0);
  const sub = [`${hours} hours`, terms.length ? `ends ${terms[terms.length - 1]}` : null].filter(Boolean).join(' · ');
  return twoLineCell(plan.exitExamCourse ? `${main} + exit exam` : main, sub);
}

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (p) => studentCell(p.student) },
  { key: 'plan', header: 'Plan', width: 'minmax(0, 1.3fr)', render: planSummary },
  { key: 'advisor', header: 'Advisor', width: 'minmax(0, 1.2fr)', render: (p) => twoLineCell(p.advisor?.fullName || 'Unknown advisor', p.advisor?.gucEmail) },
  { key: 'submitted', header: 'Submitted', width: '110px', render: (p) => dayCell(p.submittedAt) },
  { key: 'status', header: 'Status · next step', width: 'minmax(0, 1.1fr)', render: (p) => nextCell(p.status, NEXT[p.status], p.status === 'Submitted') }
];

export default function PlansInboxPage() {
  const navigate = useNavigate();
  const load = useCallback((params, options) => graduationPlansApi.list(params, options), []);
  const counts = useInboxCounts(0);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'GRADUATION_PLANS']}
      showBack={false}
      help="Search by student ID, or the advisor's name or GUC email. Filter by status, advisor or submission date. Drafts stay private to their advisor."
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors and students that need you" tabs={<InboxTabs current="plans" counts={counts} />} />

      <ReviewList
        idPrefix="inbox-plans"
        label="Submitted graduation plans"
        title="Graduation plans"
        noun={['submitted plan', 'submitted plans']}
        load={load}
        rowsKey="plans"
        statuses={['Submitted', 'Accepted']}
        showAdvisorFilter
        filterOrder={['status', 'advisor', 'range']}
        pendingStatus="Submitted"
        searchPlaceholder="Student ID, or the advisor's name or GUC email"
        caption="Waiting first, then newest · drafts stay private to their advisor"
        columns={COLUMNS}
        onOpen={(p) => navigate(`/coordinator/inbox/plans/${p.id}`)}
        getRowLabel={(p) => `Open the graduation plan of ${p.student?.fullName}`}
        emptyAll={{ title: 'No submitted plans', text: 'No advisor has submitted a graduation plan yet.' }}
        noMatch="No submitted plan matches."
      />
    </Shell>
  );
}
