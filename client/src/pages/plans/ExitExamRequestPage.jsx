import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import DecisionPanel from '../../components/requests/DecisionPanel.jsx';
import { DecisionResult, LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { exitExamsApi } from '../../services/requestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

/*
 * One exit-exam request (req 108-109). The Coordinator opens it from the Requests inbox and approves or
 * rejects it with a response note (req 109). The Advisor opens it from Plans & requests, read-only.
 */

const VIEWERS = {
  coordinator: { path: ['COORDINATOR', 'REQUESTS_INBOX', 'EXIT_EXAM_REQUEST'], back: '/coordinator/inbox?tab=exit-exams', backLabel: 'Requests inbox' },
  advisor: { path: ['ADVISOR', 'PLANS_AND_REQUESTS', 'EXIT_EXAM_REQUEST'], back: '/advisor/plans?tab=exit-exams', backLabel: 'Plans & requests' }
};

export default function ExitExamRequestPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;
  const isCoordinator = roleKey === 'coordinator';
  const { requestId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: null });
    exitExamsApi
      .detail(requestId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [requestId, reloadKey]);

  const request = view.data;
  const code = request?.course?.courseCode || 'the course';
  const closeToast = useCallback(() => setToast(''), []);

  const decide = async (decision, responseNote) => {
    const result = await exitExamsApi.decide(requestId, { decision, responseNote });
    setView({ status: 'ready', data: result, error: null });
    setToast(decision === 'Approved' ? `Approved. An exit exam can replace ${code} in the graduation plan.` : `Rejected. The advisor must place ${code} in a valid term.`);
  };

  const studentLink = (id) => (isCoordinator ? `/coordinator/people/${id}/advising` : `/advisor/students/${id}`);

  return (
    <Shell
      path={viewer.path}
      backTo={viewer.back}
      tip={
        isCoordinator
          ? 'Approve only when the course truly cannot be placed in the next Winter, Spring or Summer term.'
          : 'The Coordinator decides. You and the student see the decision and the note here.'
      }
      keybar={[
        { label: 'ROLE', value: isCoordinator ? 'Coordinator' : 'Advisor' },
        { label: 'REQUEST', value: request ? `${code} · ${request.status}` : '–' }
      ]}
    >
      <PageHead
        title={request ? `Exit exam for ${code}` : 'Exit-exam request'}
        subtitle={request ? `For ${request.student?.fullName} · ${request.student?.studentId || ''}` : 'An exit-exam request.'}
      />

      {view.status === 'loading' && <LoadingWindow title="EXIT_EXAM_REQUEST.DB" text="Loading the request" />}
      {view.status === 'error' && (
        <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo={viewer.back} backLabel={viewer.backLabel} />
      )}

      {view.status === 'ready' && (
        <>
          <div className="row wrap request-chips">
            <span className={statusChipClass(request.status)}>{request.status}</span>
            <span className="mut">Submitted {formatDateTime(request.submittedAt)}</span>
          </div>

          <div className="g2">
            <Window title="Request" icon="file">
              <dl className="dl">
                <dt>Failed course</dt>
                <dd>
                  {request.course.courseCode} · {request.course.courseName}
                </dd>
                <dt>Credit hours</dt>
                <dd>{request.course.creditHours ?? '—'}</dd>
                <dt>Offered in</dt>
                <dd>{request.course.offeringSeason.join(', ') || 'Not set'}</dd>
                <dt>Requested by</dt>
                <dd>
                  {request.advisor?.fullName || 'Unknown advisor'}
                  <span className="request-sub request-email">{request.advisor?.gucEmail}</span>
                </dd>
                <dt>Why it cannot be placed</dt>
                <dd className="request-text">{request.justification || '—'}</dd>
              </dl>
            </Window>

            <Window title="Student" icon="user">
              <dl className="dl">
                <dt>Name</dt>
                <dd>{request.student.fullName}</dd>
                <dt>Student ID</dt>
                <dd>{request.student.studentId || '—'}</dd>
                <dt>GUC email</dt>
                <dd className="request-email">{request.student.gucEmail}</dd>
                <dt>Major</dt>
                <dd>{request.student.major || '—'}</dd>
                <dt>Semester</dt>
                <dd>{request.student.currentSemester ?? '—'}</dd>
              </dl>
              <div className="row wrap request-actions">
                <Link className="btn sm" to={studentLink(request.student.id)}>
                  <i className="ic ic-user" aria-hidden="true" />
                  Advising details
                </Link>
                <Link className="btn sm" to={`${isCoordinator ? '/coordinator/people' : '/advisor/students'}/${request.student.id}/history`}>
                  <i className="ic ic-book" aria-hidden="true" />
                  Academic history
                </Link>
              </div>
            </Window>
          </div>

          {request.status === 'Pending' && isCoordinator && (
            <DecisionPanel
              idPrefix="exit-exam"
              intro="Approve to let an exit exam replace this course in the student's graduation plan."
              noteHelp="Required. The advisor and the student read this note."
              options={[
                {
                  value: 'Rejected',
                  label: 'Reject',
                  tone: 'dan',
                  icon: 'x',
                  consequence: `The advisor must place ${code} in a valid Winter, Spring or Summer term before submitting the graduation plan. This cannot be undone.`
                },
                {
                  value: 'Approved',
                  label: 'Approve',
                  tone: 'ok',
                  icon: 'check',
                  consequence: `${code} can be represented by an exit exam in ${request.student.fullName}'s graduation plan. This cannot be undone.`
                }
              ]}
              onDecide={decide}
            />
          )}
          {request.status === 'Pending' && !isCoordinator && (
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <span>Waiting for the Coordinator's decision.</span>
            </div>
          )}
          {request.status !== 'Pending' && <DecisionResult item={request} />}
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
