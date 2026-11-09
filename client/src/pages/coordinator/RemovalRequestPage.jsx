import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import { DecisionResult, LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { removalRequestsApi } from '../../services/requestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

/*
 * One mandatory-course removal request, opened from the Requests inbox search or filter results (req 68):
 * the course, the advisor's reason, the student, and the Coordinator's decision once there is one.
 */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function RemovalRequestPage() {
  const { requestId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from the inbox: Back goes back in history, so the inbox keeps its search and filters.
  // Opened from a link or a reload: there is no inbox page behind it, so Back opens the inbox.
  const [cameFromApp] = useState(location.key !== 'default');

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: null });
    removalRequestsApi
      .detail(requestId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [requestId, reloadKey]);

  const request = view.data;
  const courseCode = request?.course?.courseCode || 'the course';
  const schedules = request?.affectedSchedules || [];

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'REMOVAL_REQUEST']}
      backTo="/coordinator/inbox"
      onBack={(goToInbox) => (cameFromApp ? navigate(-1) : goToInbox())}
      tip="Back returns to the inbox with your search and filters as you left them."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'REQUEST', value: request ? `${courseCode} · ${request.status}` : '–' }
      ]}
    >
      <PageHead
        title={request ? `Remove ${courseCode}` : 'Removal request'}
        subtitle={
          request
            ? `Mandatory-course removal for ${request.student?.fullName} · ${request.student?.studentId || 'no student ID'}`
            : 'A mandatory-course removal request.'
        }
      />

      {view.status === 'loading' && <LoadingWindow title="REMOVAL_REQUEST.DB" text="Loading the request" />}
      {view.status === 'error' && (
        <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo="/coordinator/inbox" backLabel="Requests inbox" />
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
                <dt>Course</dt>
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
                <dt>Reason</dt>
                <dd className="request-text">{request.reason || '—'}</dd>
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
                <dt>Advising reason</dt>
                <dd>{request.studentAdvising?.advisingReason || '—'}</dd>
                <dt>Advisor</dt>
                <dd>{request.studentAdvising?.assignedAdvisor?.fullName || 'No advisor assigned'}</dd>
              </dl>
              <div className="row wrap request-actions">
                <Link className="btn sm" to={`/coordinator/people/${request.student.id}/advising`}>
                  <i className="ic ic-user" aria-hidden="true" />
                  Advising details
                </Link>
                <Link className="btn sm" to={`/coordinator/people/${request.student.id}/history`}>
                  <i className="ic ic-book" aria-hidden="true" />
                  Academic history
                </Link>
              </div>
            </Window>
          </div>

          {request.status === 'Pending' ? (
            <div className="alert info" role="status">
              <i className="ic ic-cal lg" aria-hidden="true" />
              <span>
                {schedules.length
                  ? `${courseCode} is in ${plural(schedules.length, 'unprocessed schedule', 'unprocessed schedules')} of this student: ${schedules
                      .map((s) => `${s.academicTerm} (${s.status})`)
                      .join(', ')}.`
                  : `No unprocessed schedule of this student holds ${courseCode} right now.`}{' '}
                This request is waiting for a coordinator decision.
              </span>
            </div>
          ) : (
            <DecisionResult item={request} />
          )}
        </>
      )}
    </Shell>
  );
}
