import { useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Slip from '../../components/paper/Slip.jsx';
import FolderTree from '../../components/paper/FolderTree.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { formatDate } from '../../utils/formatDate.js';
import './GraduationPage.css';

const toFile = (c) => ({
  id: c.id || c._id || c.courseCode,
  code: c.courseCode,
  name: c.courseName,
  // The folder already names the term, so the season column stays empty.
  offered: '',
  hours: c.creditHours ?? 0
});
const day = (value) => (value ? formatDate(value) : '');

// The exit exam as one line: course, status, date and what happens next; reasons behind a toggle.
function ExitCard({ request }) {
  const [open, setOpen] = useState(false);
  const course = request.course || {};
  const code = course.courseCode || 'the course';
  const decided = request.status === 'Approved' || request.status === 'Rejected';
  const line =
    request.status === 'Approved'
      ? `Approved ${day(request.respondedAt)}. An exit exam replaces ${code}; your advisor arranges the date with you.`
      : request.status === 'Rejected'
        ? `Not approved ${day(request.respondedAt)}. You take ${code} as planned.`
        : `Sent ${day(request.submittedAt)}. You get an alert when the coordinator decides.`;
  const hasDetails = Boolean(request.justification) || decided;
  return (
    <div className="sect">
      <div className="shd">
        <h2>Exit exam</h2>
      </div>
      <div className="grd-ecard">
        <div className="row grd-ecard-h">
          <b className="u-fw-400">{course.courseCode}</b>
          {course.courseName && <span>{course.courseName}</span>}
          <span className={statusChipClass(request.status)}>{request.status === 'Submitted' ? 'Pending' : request.status}</span>
        </div>
        <p className="grd-ecard-l">{line}</p>
        {hasDetails && (
          <div>
            <button type="button" className="grd-tg" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? 'Hide details' : 'Show details'}
            </button>
          </div>
        )}
      {open && (
        <div className="grd-eeg">
          {request.justification && (
            <Slip
              head="Why your advisor asked"
              by={request.advisor?.fullName ? { name: request.advisor.fullName, rest: ' · Advisor' } : null}
            >
              <span className="u-ws-pre-wrap u-ow-anywhere">{request.justification}</span>
            </Slip>
          )}
          {decided && (
            <Slip
              tone="rep"
              head="Coordinator’s response"
              by={request.respondedBy?.fullName ? { name: request.respondedBy.fullName, rest: ' · Coordinator' } : null}
            >
              <span className="u-ws-pre-wrap u-ow-anywhere">{request.responseNote || 'No note.'}</span>
            </Slip>
          )}
        </div>
      )}
      </div>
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
  const subtitle = accepted
    ? [
        accepted.advisor?.fullName ? `By ${accepted.advisor.fullName}, your advisor` : null,
        `accepted${accepted.respondedBy?.fullName ? ` by ${accepted.respondedBy.fullName}` : ''}${accepted.respondedAt ? ` on ${day(accepted.respondedAt)}` : ''}`
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <Shell
      path={['ADVISING_STUDENT', 'ACADEMIC_HISTORY', 'GRADUATION_PLAN']}
      backTo="/advising/history"
      help="Your plan appears here once the coordinator accepts it. Your advisor still builds each term’s schedule with you; ask them about any change."
    >
      <PageHead
        title="Graduation plan"
        chip={plan.status === 'ready' ? <span className={accepted ? 'chip green' : 'chip'}>{accepted ? 'Accepted' : 'Not accepted yet'}</span> : null}
        subtitle={subtitle}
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
          <div className="sect col grd-plan">
            {accepted ? (
              <>
                {/* With one folder, its own line already gives the total. */}
                <FolderTree
                  path={`C:\\${first.toUpperCase()}\\GRADUATION PLAN`}
                  label="Your graduation plan"
                  folders={folders}
                  totalText={folders.length > 1 ? `${accepted.totalHours} hours planned` : ''}
                />
                {accepted.responseNote && (
                  <Slip
                    tone="rep"
                    head="Coordinator’s note"
                    by={accepted.respondedBy?.fullName ? { name: accepted.respondedBy.fullName, rest: ' · Coordinator' } : null}
                  >
                    <span className="u-ws-pre-wrap u-ow-anywhere">{accepted.responseNote}</span>
                  </Slip>
                )}
              </>
            ) : (
              <p className="mut grd-none">
                Your advisor prepares your graduation plan and the coordinator reviews it. It shows here once it’s accepted.
              </p>
            )}
          </div>
          {latest && <ExitCard request={latest} />}
        </section>
      )}
    </Shell>
  );
}
