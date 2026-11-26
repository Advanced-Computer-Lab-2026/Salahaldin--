import { useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Fold from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Slip from '../../components/paper/Slip.jsx';
import Receipt from '../../components/paper/Receipt.jsx';
import FolderTree from '../../components/paper/FolderTree.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import './GraduationPage.css';

const toFile = (c) => ({
  id: c.id || c._id || c.courseCode,
  code: c.courseCode,
  name: c.courseName,
  offered: (c.offeringSeason || []).join(' / '),
  hours: c.creditHours ?? 0
});
const shortNo = (id) =>
  String(id || '')
    .slice(-6)
    .toUpperCase();
const day = (value) => (value ? formatDate(value) : '');

function ExitFold({ request }) {
  const course = request.course || {};
  const decided = request.status === 'Approved' || request.status === 'Rejected';
  const summary =
    request.status === 'Approved'
      ? `Approved ${day(request.respondedAt)} · an exit exam replaces ${course.courseCode || 'the course'}`
      : request.status === 'Rejected'
        ? `Not approved ${day(request.respondedAt)} · you take ${course.courseCode || 'the course'} as planned`
        : `Waiting for the coordinator · sent ${day(request.submittedAt)}`;
  return (
    <div className="sect">
      <Fold
        id="grad.exit"
        level="h2"
        title="Exit exam"
        summary={summary}
        right={<span className={statusChipClass(request.status)}>{request.status === 'Submitted' ? 'Pending' : request.status}</span>}
      >
        <div className="grd-eeg">
          <Receipt
            title="Exit-exam request"
            number={`No. ${shortNo(request.id)}`}
            rows={[
              ['Course', [course.courseCode, course.courseName].filter(Boolean).join(' · ') || '—'],
              ['Asked for by', request.advisor?.fullName ? `${request.advisor.fullName}, your advisor` : 'Your advisor'],
              [decided ? 'Decided on' : 'Sent on', formatDateTime(decided ? request.respondedAt : request.submittedAt)]
            ]}
            signature={decided && request.respondedBy?.fullName ? { name: request.respondedBy.fullName, role: 'Coordinator' } : null}
            stamp={decided ? { status: request.status, text: request.status } : null}
          />
          <div className="col grd-stk">
            {request.justification && (
              <Slip head={`Why your advisor asked · ${day(request.submittedAt)}`}>
                <span className="u-ws-pre-wrap u-ow-anywhere">{request.justification}</span>
              </Slip>
            )}
            {decided && (
              <Slip
                tone="rep"
                head={`Coordinator’s response · ${day(request.respondedAt)}`}
                by={request.respondedBy?.fullName ? { name: request.respondedBy.fullName, rest: ' · Coordinator' } : null}
              >
                <span className="u-ws-pre-wrap u-ow-anywhere">{request.responseNote || 'No note.'}</span>
              </Slip>
            )}
          </div>
        </div>
        <div className="why info grd-in">
          {request.status === 'Approved'
            ? 'Your advisor arranges the exam date with you.'
            : request.status === 'Rejected'
              ? 'Your advisor places the course in your plan instead.'
              : 'You get an alert when the coordinator decides.'}
        </div>
      </Fold>
    </div>
  );
}

function useLoad(loader) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [key, setKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading', data: null, error: '' });
    loader({ signal: controller.signal })
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setState({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [loader, key]);
  return [state, () => setKey((k) => k + 1)];
}

const loadPlan = (options) => graduationPlansApi.mine(options);
const loadExits = (options) => exitExamsApi.mine(options);

function Failed({ title, error, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{title}</b>
        <span>{cleanMessage(error)}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GraduationPage() {
  const { user } = useAuth();
  const [plan, reloadPlan] = useLoad(loadPlan);
  const [exits, reloadExits] = useLoad(loadExits);
  const accepted = plan.status === 'ready' ? plan.data : null;
  const requests = exits.status === 'ready' ? exits.data.requests : [];
  const latest = requests[0];
  const first = String(user?.fullName || 'Me').split(/\s+/)[0];
  const exitCourse = accepted?.exitExamCourse;
  const folders = accepted
    ? [
        ...accepted.byTerm.map((t) => ({
          key: String(t.academicTerm.id),
          name: t.academicTerm.label,
          kind: 'term',
          limit: null,
          courses: t.courses.map(toFile)
        })),
        ...(exitCourse
          ? [
              {
                key: 'exit',
                name: 'Exit exam',
                kind: 'exit',
                meta: latest?.status === 'Approved' ? `approved ${day(latest.respondedAt)}` : 'approved',
                courses: [toFile(exitCourse)]
              }
            ]
          : [])
      ]
    : [];
  const lastTerm = accepted?.byTerm[accepted.byTerm.length - 1]?.academicTerm?.label;
  const planSummary = accepted
    ? [
        `${accepted.byTerm.length} ${accepted.byTerm.length === 1 ? 'term' : 'terms'}`,
        lastTerm ? `ends ${lastTerm}` : null,
        accepted.respondedAt ? `accepted ${day(accepted.respondedAt)}` : null
      ]
        .filter(Boolean)
        .join(' · ')
    : plan.status === 'ready'
      ? 'Not accepted yet'
      : '';
  const pendingExit = latest && latest.status !== 'Approved' && latest.status !== 'Rejected';

  return (
    <Shell
      path={['ADVISING_STUDENT', 'ACADEMIC_HISTORY', 'GRADUATION_PLAN']}
      backTo="/advising/history"
      help="Your plan appears here once the coordinator accepts it. Ask your advisor about any change."
    >
      <PageHead
        title="Graduation plan"
        chip={plan.status === 'ready' ? <span className={accepted ? 'chip green' : 'chip'}>{accepted ? 'Accepted' : 'Not accepted yet'}</span> : null}
        subtitle={[
          user?.fullName,
          user?.studentId,
          [user?.major, user?.currentSemester != null ? `semester ${user.currentSemester}` : null].filter(Boolean).join(', ')
        ]
          .filter(Boolean)
          .join(' · ')}
        box={
          plan.status === 'ready' ? (
            <NextBox turn={false}>
              {accepted
                ? pendingExit
                  ? 'Nothing to do. The coordinator is deciding on your exit exam.'
                  : 'Nothing to do. Your plan is accepted.'
                : 'Nothing to do. Your advisor prepares the plan and the coordinator reviews it.'}
            </NextBox>
          ) : null
        }
      />

      {plan.status === 'loading' && (
        <p className="px" role="status">
          Loading your plan
          <span className="cur u-ml-8" />
        </p>
      )}
      {plan.status === 'error' && <Failed title="Could not load your graduation plan" error={plan.error} onRetry={reloadPlan} />}
      {exits.status === 'error' && <Failed title="Could not load your exit-exam requests" error={exits.error} onRetry={reloadExits} />}

      {plan.status === 'ready' && (
        <section className="win grd-win" aria-label="Graduation plan">
          <div className="sect">
            <Fold id="grad.plan" level="h2" title="My plan" summary={planSummary}>
              {accepted ? (
                <>
                  <div className="grd-plst">
                    <div className="col grd-meta">
                      <span>Made by your advisor {accepted.advisor?.fullName || ''}</span>
                      <span>
                        Accepted {day(accepted.respondedAt)} by {accepted.respondedBy?.fullName || 'the coordinator'}
                      </span>
                    </div>
                    <FolderTree
                      path={`C:\\${first.toUpperCase()}\\GRADUATION PLAN`}
                      label="Your graduation plan"
                      folders={folders}
                      totalText={`${accepted.totalHours} hours planned`}
                    />
                  </div>
                  <div className="grd-eeg">
                    {accepted.responseNote && (
                      <Slip
                        tone="rep"
                        head={`Coordinator’s note · ${day(accepted.respondedAt)}`}
                        by={accepted.respondedBy?.fullName ? { name: accepted.respondedBy.fullName, rest: ' · Coordinator' } : null}
                      >
                        <span className="u-ws-pre-wrap u-ow-anywhere">{accepted.responseNote}</span>
                      </Slip>
                    )}
                    <div className="why info">
                      <span>This is your plan to graduate{lastTerm ? ` by ${lastTerm}` : ''}. Your advisor still builds each term’s schedule with you.</span>
                    </div>
                  </div>
                </>
              ) : (
                <p className="mut grd-in">
                  Your advisor prepares your graduation plan and the coordinator reviews it. It shows here as soon as the coordinator accepts it.
                </p>
              )}
            </Fold>
          </div>
          {latest && <ExitFold request={latest} />}
        </section>
      )}
    </Shell>
  );
}
