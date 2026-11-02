import { useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import { courseCell, dateCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { exitExamsApi, graduationPlansApi } from '../../services/requestsApi.js';
import { formatDate } from '../../utils/formatDate.js';

/*
 * Advisor "Plans & requests".
 *   Graduation plans  req 110: the plans this advisor created and their statuses. Drafts are private to
 *                     the advisor; a plan the Coordinator rejected comes back as a draft with the note.
 *   Exit exams        req 108: the advisor's exit-exam requests (and those for their assigned students),
 *                     with a button to request a new one.
 */

const PLAN_COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1.2fr)', render: (p) => studentCell(p.student) },
  {
    key: 'plan',
    header: 'Plan',
    width: 'minmax(0, 1fr)',
    render: (p) => (
      <>
        {p.courseCount} {p.courseCount === 1 ? 'course' : 'courses'} · {p.totalHours} credit hours
        <span className="sub">{p.terms.join(', ') || 'No terms yet'}</span>
      </>
    )
  },
  { key: 'submitted', header: 'Submitted', width: '170px', render: (p) => dateCell(p.submittedAt, 'Not submitted') },
  {
    key: 'status',
    header: 'Status',
    width: '190px',
    render: (p) => (
      <span className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
        {statusCell(p.status)}
        {p.returnedByCoordinator && <span className="chip red">Returned {formatDate(p.respondedAt)}</span>}
      </span>
    )
  }
];

const EXIT_COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1.1fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1.1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 1fr)', render: (r) => r.advisor?.fullName || '—' },
  { key: 'submitted', header: 'Submitted', width: '170px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) }
];

const TABS = [
  { key: 'plans', label: 'Graduation plans' },
  { key: 'exit-exams', label: 'Exit exams' }
];

export default function PlansRequestsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'exit-exams' ? 'exit-exams' : 'plans';
  const pick = (key) => setSearchParams(key === 'plans' ? {} : { tab: key }, { replace: true });
  const loadPlans = useCallback((params, options) => graduationPlansApi.list(params, options), []);
  const loadExits = useCallback((params, options) => exitExamsApi.list(params, options), []);

  const onTabKey = (event, index) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = TABS[(index + 1) % TABS.length];
    pick(next.key);
    requestAnimationFrame(() => document.getElementById(`plans-tab-${next.key}`)?.focus());
  };

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS']}
      showBack={false}
      tip="Your drafts are private. The Coordinator only sees a plan once you submit it."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'VIEW', value: tab === 'plans' ? 'Graduation plans' : 'Exit exams' }
      ]}
    >
      <PageHead
        title="Plans & requests"
        subtitle="Graduation plans you created and exit-exam requests for your students."
        actions={
          <Link className="btn pri" to="/advisor/plans/exit-exams/new">
            <i className="ic ic-plus" aria-hidden="true" />
            Request exit exam
          </Link>
        }
      />

      <div className="tabs review-tabs" role="tablist" aria-label="Plans and requests">
        {TABS.map((item, index) => (
          <button
            key={item.key}
            id={`plans-tab-${item.key}`}
            type="button"
            role="tab"
            className={`tab ${tab === item.key ? 'on' : ''}`.trim()}
            aria-selected={tab === item.key}
            aria-controls="plans-panel"
            tabIndex={tab === item.key ? 0 : -1}
            onClick={() => pick(item.key)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div id="plans-panel" role="tabpanel" aria-labelledby={`plans-tab-${tab}`}>
        {tab === 'plans' ? (
          <ReviewList
            key="plans"
            idPrefix="advisor-plans"
            label="My graduation plans"
            title="MY_GRADUATION_PLANS.DB"
            noun={['plan', 'plans']}
            load={loadPlans}
            rowsKey="plans"
            statuses={['Draft', 'Submitted', 'Accepted']}
            searchPlaceholder="Student ID (64-12345) or name"
            columns={PLAN_COLUMNS}
            onOpen={(p) => navigate(`/advisor/plans/${p.id}`)}
            getRowLabel={(p) => `Open the graduation plan of ${p.student?.fullName}`}
            emptyAll={{ title: 'No plans yet', text: 'You have not created a graduation plan yet.' }}
          />
        ) : (
          <ReviewList
            key="exit-exams"
            idPrefix="advisor-exits"
            label="Exit-exam requests"
            title="EXIT_EXAM_REQUESTS.DB"
            noun={['request', 'requests']}
            load={loadExits}
            rowsKey="requests"
            statuses={['Pending', 'Approved', 'Rejected']}
            searchPlaceholder="Student ID (64-12345) or name, or course code"
            columns={EXIT_COLUMNS}
            onOpen={(r) => navigate(`/advisor/plans/exit-exams/${r.id}`)}
            getRowLabel={(r) => `Open the exit-exam request for ${r.course?.courseCode} of ${r.student?.fullName}`}
            emptyAll={{ title: 'No exit-exam requests', text: 'Use Request exit exam above for a student with exactly one remaining failed course.' }}
          />
        )}
      </div>
    </Shell>
  );
}
