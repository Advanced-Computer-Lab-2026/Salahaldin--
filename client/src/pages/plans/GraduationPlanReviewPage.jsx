import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import DecisionPanel from '../../components/requests/DecisionPanel.jsx';
import PlanTerms from '../../components/requests/PlanTerms.jsx';
import { DecisionResult, LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

/*
 * One graduation plan with its courses grouped by term.
 *   Coordinator (Requests inbox > Graduation plans): accept or reject a submitted plan with a note (req 113).
 *     Accepting confirms the student can finish within one year; the server re-checks the plan against today's
 *     terms and records first, and the page shows anything that would stop an acceptance.
 *     Rejecting sends the plan back to its Advisor as a private draft, so the Coordinator no longer sees it.
 *   Advisor (Plans & requests > Graduation plans): read-only view of a submitted or accepted plan they created (req 110).
 */

const VIEWERS = {
  coordinator: { path: ['COORDINATOR', 'REQUESTS_INBOX', 'GRADUATION_PLAN'], back: '/coordinator/inbox/plans', backLabel: 'Requests inbox' },
  advisor: { path: ['ADVISOR', 'PLANS_AND_REQUESTS', 'GRADUATION_PLAN'], back: '/advisor/plans/graduation', backLabel: 'Plans & requests' }
};

const STEPS = ['Draft', 'Submitted', 'Accepted'];

export function PlanSteps({ status, returned }) {
  const at = STEPS.indexOf(status);
  return (
    <div className="steps" role="list" aria-label="Graduation plan progress">
      {STEPS.map((step, index) => (
        <div key={step} role="listitem" className={`st ${index < at || status === 'Accepted' ? 'done' : index === at ? 'cur' : ''}`.trim()}>
          <span className="dot">{index + 1}</span>
          {step === 'Draft' && returned ? 'Draft (returned)' : step}
        </div>
      ))}
    </div>
  );
}

export default function GraduationPlanReviewPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;
  const isCoordinator = roleKey === 'coordinator';
  const { planId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from a list: Back keeps its search and filters. Opened from a link: Back opens the list.
  const [cameFromApp] = useState(location.key !== 'default');

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: null });
    graduationPlansApi
      .detail(planId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [planId, reloadKey]);

  const plan = view.data;
  const closeToast = useCallback(() => setToast(''), []);
  const name = plan?.student?.fullName || 'the student';

  const decide = async (decision, responseNote) => {
    let result;
    try {
      result = await graduationPlansApi.decide(planId, { decision, responseNote });
    } catch (err) {
      // Decided by another Coordinator, or no longer acceptable: reload to show what stands now.
      if (err.status === 409 || err.status === 404) {
        setNotice(err.message);
        setReloadKey((k) => k + 1);
      }
      throw err;
    }
    setView({ status: 'ready', data: { ...result, acceptanceProblems: [] }, error: null });
    setToast(decision === 'Accepted' ? `Accepted. ${name} can now see the plan.` : `Rejected. The plan went back to ${result.advisor?.fullName || 'its advisor'} as a draft.`);
  };

  const problems = plan?.acceptanceProblems || [];
  const studentBase = isCoordinator ? '/coordinator/people' : '/advisor/students';

  return (
    <Shell
      path={viewer.path}
      backTo={viewer.back}
      onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}
      tip={
        isCoordinator
          ? 'Accept only if the student can finish every remaining requirement within one year.'
          : 'Submitted plans are read-only while the Coordinator decides. A rejected plan comes back to you as a draft.'
      }
      keybar={[
        { label: 'ROLE', value: isCoordinator ? 'Coordinator' : 'Advisor' },
        { label: 'PLAN', value: plan ? `${plan.status} · ${plan.totalHours} credit hours` : '–' }
      ]}
    >
      <PageHead
        title={plan ? `Graduation plan: ${name}` : 'Graduation plan'}
        subtitle={plan ? [plan.student?.studentId, plan.student?.major, plan.advisor ? `by ${plan.advisor.fullName}` : null].filter(Boolean).join(' · ') : 'A graduation plan.'}
      />

      {view.status === 'loading' && <LoadingWindow title="GRADUATION_PLAN.DB" text="Loading the plan" />}
      {view.status === 'error' && (
        <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo={viewer.back} backLabel={viewer.backLabel} />
      )}

      {view.status === 'ready' && (
        <>
          <PlanSteps status={plan.status} returned={plan.returnedByCoordinator} />
          <div className="row wrap request-chips">
            <span className={statusChipClass(plan.status)}>{plan.status}</span>
            {plan.returnedByCoordinator && <span className="chip red">Returned by the Coordinator</span>}
            {plan.submittedAt && <span className="mut">Submitted {formatDateTime(plan.submittedAt)}</span>}
          </div>

          <div className="g4">
            <div className="kpi">
              <span>Courses</span>
              <b>{plan.courseCount}</b>
              <small>Placed in the plan</small>
            </div>
            <div className="kpi">
              <span>Credit hours</span>
              <b>{plan.totalHours}</b>
              <small>All terms together</small>
            </div>
            <div className="kpi">
              <span>Terms</span>
              <b>{plan.byTerm.length}</b>
              <small>{plan.terms.join(', ') || 'None'}</small>
            </div>
            <div className="kpi">
              <span>Exit exam</span>
              <b>{plan.exitExamCourse ? plan.exitExamCourse.courseCode : 'None'}</b>
              <small>{plan.exitExamCourse ? 'Replaces the failed course' : 'Not used'}</small>
            </div>
          </div>

          <PlanTerms plan={plan} />

          <Window title="Student" icon="user">
            <dl className="dl">
              <dt>Name</dt>
              <dd>{plan.student?.fullName || '—'}</dd>
              <dt>Student ID</dt>
              <dd>{plan.student?.studentId || '—'}</dd>
              <dt>GUC email</dt>
              <dd className="request-email">{plan.student?.gucEmail || '—'}</dd>
              <dt>Semester</dt>
              <dd>{plan.student?.currentSemester ?? '—'}</dd>
              <dt>Advisor</dt>
              <dd>
                {plan.advisor?.fullName || '—'}
                <span className="request-sub request-email">{plan.advisor?.gucEmail}</span>
              </dd>
            </dl>
            {plan.student && (
              <div className="row wrap request-actions">
                <Link className="btn sm" to={`${studentBase}/${plan.student.id}${isCoordinator ? '/advising' : ''}`}>
                  <i className="ic ic-user" aria-hidden="true" />
                  Advising details
                </Link>
                <Link className="btn sm" to={`${studentBase}/${plan.student.id}/history`}>
                  <i className="ic ic-book" aria-hidden="true" />
                  Academic history
                </Link>
              </div>
            )}
          </Window>

          {notice && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {plan.status === 'Submitted' && isCoordinator && problems.length > 0 && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Cannot be accepted as it is</b>
                <span>Checked against today's terms and records. Reject it with a note so the advisor can fix:</span>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {plan.status === 'Submitted' && isCoordinator && (
            <DecisionPanel
              idPrefix="plan"
              intro="Accept to confirm the student can complete the remaining graduation requirements within one year."
              noteHelp="Required. The advisor reads this note; the student sees it once the plan is accepted."
              blocked={problems.length ? { Accepted: problems.join(' ') } : {}}
              options={[
                {
                  value: 'Rejected',
                  label: 'Reject',
                  tone: 'dan',
                  icon: 'x',
                  consequence: `The plan goes back to ${plan.advisor?.fullName || 'its advisor'} as a private draft they can correct and submit again.`
                },
                {
                  value: 'Accepted',
                  label: 'Accept',
                  tone: 'ok',
                  icon: 'check',
                  consequence: `You confirm that ${name} can complete the remaining graduation requirements within one year. ${name} will see this plan. This cannot be undone.`
                }
              ]}
              onDecide={decide}
            />
          )}
          {plan.status === 'Submitted' && !isCoordinator && (
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <span>Submitted and read-only. Waiting for the Coordinator's decision.</span>
            </div>
          )}
          {plan.status === 'Draft' && (
            <div className="alert info" role="status">
              <i className="ic ic-lock lg" aria-hidden="true" />
              <span>
                {isCoordinator
                  ? `Rejected. The plan went back to ${plan.advisor?.fullName || 'its advisor'} as a private draft, so it leaves your inbox.`
                  : 'Private draft. Only you can see it until you submit it.'}
              </span>
              {!isCoordinator && plan.student && (
                <Link className="btn sm" to={`/advisor/students/${plan.student.id}/graduation-plan`}>
                  <i className="ic ic-file" aria-hidden="true" />
                  Edit the draft
                </Link>
              )}
            </div>
          )}
          {plan.status === 'Accepted' && <DecisionResult item={plan} />}
          {plan.returnedByCoordinator && <DecisionResult item={{ ...plan, status: 'Rejected' }} />}
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
