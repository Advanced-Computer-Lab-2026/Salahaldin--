import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import InboxTabs, { useInboxCounts } from '../../components/requests/InboxTabs.jsx';
import { advisorCell, dateCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';

/*
 * Coordinator "Requests inbox", Graduation plans tab.
 *   req 110  every submitted graduation plan and its status (Submitted or Accepted). Private drafts never appear:
 *            the server does not send them to a Coordinator.
 *   req 111  filter by status, Advisor and submission date
 *   req 112  search by student ID, or the Advisor's name or GUC email
 * Opening a row shows the plan by term, where a Submitted plan is accepted or rejected (req 113).
 */

export function planSummary(plan) {
  const parts = [`${plan.courseCount} ${plan.courseCount === 1 ? 'course' : 'courses'}`, `${plan.totalHours} h`];
  if (plan.exitExamCourse) parts.push(`exit exam ${plan.exitExamCourse.courseCode}`);
  return (
    <>
      {parts.join(' · ')}
      <span className="sub">{plan.terms.join(', ') || 'No term yet'}</span>
    </>
  );
}

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (p) => studentCell(p.student) },
  { key: 'advisor', header: 'Advisor', width: 'minmax(0, 1.3fr)', render: (p) => advisorCell(p.advisor) },
  { key: 'plan', header: 'Plan', width: 'minmax(0, 1.2fr)', render: planSummary },
  { key: 'submitted', header: 'Submitted', width: '150px', render: (p) => dateCell(p.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (p) => statusCell(p.status) }
];

export default function PlansInboxPage() {
  const navigate = useNavigate();
  const [countKey, setCountKey] = useState(0);
  const load = useCallback((params, options) => graduationPlansApi.list(params, options), []);
  const counts = useInboxCounts(countKey);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'GRADUATION_PLANS']}
      showBack={false}
      navCounts={{ '/coordinator/inbox': total }}
      tip="Search by student ID, or the advisor's name or GUC email. Filter by status, advisor or submission date. Drafts stay private to their advisor."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${counts.plans} submitted` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Requests from advisors that need a coordinator's decision." />
      <InboxTabs current="plans" counts={counts} />

      <ReviewList
        idPrefix="inbox-plans"
        label="Submitted graduation plans"
        title="GRADUATION_PLANS.DB"
        noun={['plan', 'plans']}
        load={load}
        rowsKey="plans"
        statuses={['Submitted', 'Accepted']}
        showAdvisorFilter
        searchPlaceholder="Student ID (50-11111), advisor name or GUC email"
        columns={COLUMNS}
        onOpen={(p) => navigate(`/coordinator/inbox/plans/${p.id}`)}
        getRowLabel={(p) => `Open the graduation plan of ${p.student?.fullName}`}
        emptyAll={{ title: 'No submitted plans', text: 'No advisor has submitted a graduation plan yet.' }}
        onRefresh={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
