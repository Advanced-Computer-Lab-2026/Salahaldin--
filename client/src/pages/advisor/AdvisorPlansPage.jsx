import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import PlansTabs, { usePlansCounts } from '../../components/requests/PlansTabs.jsx';
import { dateCell, studentCell } from '../../components/requests/requestCells.jsx';
import { planSummary } from '../coordinator/PlansInboxPage.jsx';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { statusChipClass } from '../../utils/statusChips.js';

/*
 * Advisor "Plans & requests", Graduation plans tab (req 110): the graduation plans I created and their statuses.
 * Only my own plans are sent (my private drafts included, because only I can see them). A Submitted or Accepted plan
 * opens read-only; a Draft opens in the plan editor (req 104), including one the Coordinator sent back (req 113).
 */

const COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (p) => studentCell(p.student) },
  { key: 'plan', header: 'Plan', width: 'minmax(0, 1.2fr)', render: planSummary },
  { key: 'submitted', header: 'Submitted', width: '150px', render: (p) => dateCell(p.submittedAt, 'Not submitted') },
  {
    key: 'status',
    header: 'Status',
    width: '170px',
    render: (p) => (
      <>
        <span className={statusChipClass(p.status)}>{p.status}</span>
        {p.returnedByCoordinator && <span className="sub">Sent back by the Coordinator</span>}
      </>
    )
  }
];

export default function AdvisorPlansPage() {
  const navigate = useNavigate();
  const [countKey, setCountKey] = useState(0);
  const load = useCallback((params, options) => graduationPlansApi.list(params, options), []);
  const counts = usePlansCounts(countKey);

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'GRADUATION_PLANS']}
      showBack={false}
      tip="Drafts are private to you. A submitted plan is read-only until the Coordinator decides; a rejected one comes back here as a draft."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'SENT BACK', value: `${counts.plans}` }
      ]}
    >
      <PageHead title="Plans & requests" subtitle="Requests you sent for your advising students, and their graduation plans." />
      <PlansTabs current="plans" counts={counts} />

      <ReviewList
        idPrefix="advisor-plans"
        label="My graduation plans"
        title="MY_GRADUATION_PLANS.DB"
        noun={['plan', 'plans']}
        load={load}
        rowsKey="plans"
        statuses={['Draft', 'Submitted', 'Accepted']}
        searchPlaceholder="Student ID (50-11111) or name"
        columns={COLUMNS}
        onOpen={(p) =>
          p.status === 'Draft'
            ? navigate(`/advisor/students/${p.student?.id}/graduation-plan`)
            : navigate(`/advisor/plans/graduation/${p.id}`)
        }
        getRowLabel={(p) => `Open the graduation plan of ${p.student?.fullName}`}
        emptyAll={{ title: 'No graduation plans', text: "You have not made a graduation plan yet. Start one from a student's Graduation plan tab." }}
        onRefresh={() => setCountKey((key) => key + 1)}
      />
    </Shell>
  );
}
