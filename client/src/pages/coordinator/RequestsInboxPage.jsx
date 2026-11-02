import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReviewList from '../../components/requests/ReviewList.jsx';
import { advisorCell, courseCell, dateCell, statusCell, studentCell } from '../../components/requests/requestCells.jsx';
import { exitExamsApi, graduationPlansApi, removalRequestsApi } from '../../services/requestsApi.js';

/*
 * Coordinator "Requests inbox": every advising request that needs a Coordinator decision, one tab per kind.
 *   Course removals   req 65 list, 66 search, 67 filter, 68 open details (decision there, req 69)
 *   Exit exams        req 109 (decision on the details page)
 *   Graduation plans  req 110 list, 111 filter, 112 search (decision on the details page, req 113)
 * Private graduation-plan drafts never appear here: the server only returns submitted and accepted plans.
 */

const TABS = [
  {
    key: 'removals',
    label: 'Course removals',
    waiting: 'Pending',
    countLoad: (options) => removalRequestsApi.list({ status: 'Pending' }, options)
  },
  {
    key: 'exit-exams',
    label: 'Exit exams',
    waiting: 'Pending',
    countLoad: (options) => exitExamsApi.list({ status: 'Pending' }, options)
  },
  {
    key: 'plans',
    label: 'Graduation plans',
    waiting: 'Submitted',
    countLoad: (options) => graduationPlansApi.list({ status: 'Submitted' }, options)
  }
];

const REMOVAL_COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1.1fr)', render: (r) => studentCell(r.student) },
  { key: 'course', header: 'Course', width: 'minmax(0, 1.1fr)', render: (r) => courseCell(r.course) },
  { key: 'advisor', header: 'Requested by', width: 'minmax(0, 1.2fr)', render: (r) => advisorCell(r.advisor) },
  { key: 'submitted', header: 'Submitted', width: '170px', render: (r) => dateCell(r.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (r) => statusCell(r.status) }
];

const EXIT_COLUMNS = REMOVAL_COLUMNS;

const PLAN_COLUMNS = [
  { key: 'student', header: 'Student', width: 'minmax(0, 1.1fr)', render: (p) => studentCell(p.student) },
  { key: 'advisor', header: 'Advisor', width: 'minmax(0, 1.2fr)', render: (p) => advisorCell(p.advisor) },
  {
    key: 'courses',
    header: 'Plan',
    width: 'minmax(0, 1fr)',
    render: (p) => (
      <>
        {p.courseCount} {p.courseCount === 1 ? 'course' : 'courses'} · {p.totalHours} credit hours
        <span className="sub">{p.terms.length > 0 ? p.terms.join(', ') : 'No terms'}</span>
        {p.exitExamCourse && <span className="sub">Exit exam: {p.exitExamCourse.courseCode}</span>}
      </>
    )
  },
  { key: 'submitted', header: 'Submitted', width: '170px', render: (p) => dateCell(p.submittedAt) },
  { key: 'status', header: 'Status', width: '120px', render: (p) => statusCell(p.status) }
];

const PANELS = {
  removals: {
    label: 'Mandatory-course removal requests',
    title: 'REMOVAL_REQUESTS.DB',
    noun: ['request', 'requests'],
    load: (params, options) => removalRequestsApi.list(params, options),
    rowsKey: 'requests',
    statuses: ['Pending', 'Approved', 'Rejected'],
    searchPlaceholder: 'Student ID (64-12345), course code (CSEN 501), advisor name or GUC email',
    columns: REMOVAL_COLUMNS,
    open: (r) => `/coordinator/inbox/removals/${r.id}`,
    rowLabel: (r) => `Open the removal request for ${r.course?.courseCode} of ${r.student?.fullName}`,
    emptyAll: { title: 'No removal requests', text: 'No advisor has asked to remove a mandatory course yet.' }
  },
  'exit-exams': {
    label: 'Exit-exam requests',
    title: 'EXIT_EXAM_REQUESTS.DB',
    noun: ['request', 'requests'],
    load: (params, options) => exitExamsApi.list(params, options),
    rowsKey: 'requests',
    statuses: ['Pending', 'Approved', 'Rejected'],
    searchPlaceholder: 'Student ID (64-12345) or name, course code, advisor name or GUC email',
    columns: EXIT_COLUMNS,
    open: (r) => `/coordinator/inbox/exit-exams/${r.id}`,
    rowLabel: (r) => `Open the exit-exam request for ${r.course?.courseCode} of ${r.student?.fullName}`,
    emptyAll: { title: 'No exit-exam requests', text: 'No advisor has requested an exit exam yet.' }
  },
  plans: {
    label: 'Submitted graduation plans',
    title: 'GRADUATION_PLANS.DB',
    noun: ['plan', 'plans'],
    load: (params, options) => graduationPlansApi.list(params, options),
    rowsKey: 'plans',
    statuses: ['Submitted', 'Accepted'],
    searchPlaceholder: 'Student ID (64-12345) or name, advisor name or GUC email',
    columns: PLAN_COLUMNS,
    open: (p) => `/coordinator/inbox/plans/${p.id}`,
    rowLabel: (p) => `Open the graduation plan of ${p.student?.fullName}`,
    emptyAll: {
      title: 'No submitted plans',
      text: 'No advisor has submitted a graduation plan yet. Drafts stay private to the advisor until they submit them.'
    }
  }
};

export default function RequestsInboxPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = PANELS[searchParams.get('tab')] ? searchParams.get('tab') : 'removals';
  const panel = PANELS[tab];
  const [counts, setCounts] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    TABS.forEach((item) => {
      item
        .countLoad({ signal: controller.signal })
        .then((data) => setCounts((current) => ({ ...current, [item.key]: data?.filtered ?? 0 })))
        .catch(() => {});
    });
    return () => controller.abort();
  }, []);

  const pick = (key) => setSearchParams(key === 'removals' ? {} : { tab: key }, { replace: true });
  const load = useCallback((params, options) => panel.load(params, options), [panel]);
  const waitingTotal = Object.values(counts).reduce((sum, n) => sum + n, 0);

  const onTabKey = (event, index) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    pick(next.key);
    requestAnimationFrame(() => document.getElementById(`inbox-tab-${next.key}`)?.focus());
  };

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX']}
      showBack={false}
      navCounts={{ '/coordinator/inbox': waitingTotal }}
      tip="Open any row to see the full request and give your decision. Every decision needs a response note."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'WAITING', value: `${waitingTotal} for your decision` }
      ]}
    >
      <PageHead title="Requests inbox" subtitle="Advising requests and graduation plans that need a coordinator decision." />

      <div className="tabs review-tabs" role="tablist" aria-label="Request types">
        {TABS.map((item, index) => (
          <button
            key={item.key}
            id={`inbox-tab-${item.key}`}
            type="button"
            role="tab"
            className={`tab ${tab === item.key ? 'on' : ''}`.trim()}
            aria-selected={tab === item.key}
            aria-controls="inbox-panel"
            tabIndex={tab === item.key ? 0 : -1}
            onClick={() => pick(item.key)}
            onKeyDown={(event) => onTabKey(event, index)}
          >
            {item.label}
            {counts[item.key] > 0 && (
              <span className="n" aria-label={`${counts[item.key]} ${item.waiting.toLowerCase()}`}>
                {counts[item.key]}
              </span>
            )}
          </button>
        ))}
      </div>

      <div id="inbox-panel" role="tabpanel" aria-labelledby={`inbox-tab-${tab}`}>
        <ReviewList
          key={tab}
          idPrefix={`inbox-${tab}`}
          label={panel.label}
          title={panel.title}
          noun={panel.noun}
          load={load}
          rowsKey={panel.rowsKey}
          statuses={panel.statuses}
          showAdvisorFilter
          searchPlaceholder={panel.searchPlaceholder}
          columns={panel.columns}
          onOpen={(row) => navigate(panel.open(row))}
          getRowLabel={panel.rowLabel}
          emptyAll={panel.emptyAll}
        />
      </div>
    </Shell>
  );
}
