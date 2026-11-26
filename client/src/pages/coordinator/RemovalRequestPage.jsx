import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Stamp from '../../components/paper/Stamp.jsx';
import { DecidedPane, DecisionPane, Split } from '../../components/requests/Decide.jsx';
import { LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { removalRequestsApi } from '../../services/requestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';
import './RemovalRequestPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const when = (value) => (value ? `${formatDay(value)}, ${formatTime(value)}` : '—');
const firstName = (name) => String(name || 'the student').split(/\s+/)[0];

export default function RemovalRequestPage() {
  const { requestId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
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

  useEffect(() => setNotice(''), [requestId]);

  const request = view.data;
  const code = request?.course?.courseCode || 'the course';
  const first = firstName(request?.student?.fullName);
  const schedules = request?.affectedSchedules || [];
  const closeToast = useCallback(() => setToast(''), []);

  const decide = async (decision, responseNote) => {
    let result;
    try {
      result = await removalRequestsApi.decide(requestId, { decision, responseNote });
    } catch (err) {
      if (err.status === 409) {
        setNotice(err.message);
        setReloadKey((k) => k + 1);
      }
      throw err;
    }
    setView({ status: 'ready', data: { ...request, ...result, affectedSchedules: [] }, error: null });
    setToast(
      decision === 'Approved'
        ? `Approved. ${code} is no longer mandatory${
            result.removedFromSchedules ? ` and was removed from ${plural(result.removedFromSchedules, 'unprocessed schedule', 'unprocessed schedules')}` : ''
          }.`
        : `Rejected. ${code} stays mandatory.`
    );
  };

  const pending = request?.status === 'Pending';
  const approveText = `Remove ${code} from ${first}'s mandatory list${
    schedules.length
      ? ` and from ${plural(schedules.length, 'unprocessed schedule', 'unprocessed schedules')} (${schedules.map((s) => s.academicTerm).join(', ')})`
      : ''
  }.${schedules.length ? '' : ' No unprocessed schedule holds it right now.'}`;

  const student = request?.student;
  const course = request?.course;

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'REMOVAL_REQUEST']}
      backTo="/coordinator/inbox"
      onBack={(goToInbox) => (cameFromApp ? navigate(-1) : goToInbox())}
      help="Back returns to the inbox with your search and filters as you left them."
    >
      <PageHead
        title="Course removal request"
        chip={request && <span className={statusChipClass(request.status)}>{request.status}</span>}
        subtitle={request ? `From ${request.advisor?.fullName || 'an unknown advisor'} · ${when(request.submittedAt)}` : 'A mandatory-course removal request.'}
        box={
          request &&
          (pending ? (
            <NextBox> approve or reject, with a note.</NextBox>
          ) : (
            <NextBox turn={false} icon="check">
              {request.status === 'Approved' ? `Approved. ${code} is no longer mandatory for ${first}.` : `Rejected. ${code} stays mandatory.`}
            </NextBox>
          ))
        }
      />

      {view.status === 'loading' && <LoadingWindow title="Removal request" text="Loading the request" />}
      {view.status === 'error' && (
        <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo="/coordinator/inbox" backLabel="Requests inbox" />
      )}

      {notice && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {view.status === 'ready' && (
        <Split decided={!pending}>
          <section className="win" aria-label="The request">
            <div className="rrq-form">
              <div className="cform">
                <div className="cf-head">
                  <b>Course removal request</b>
                  <span>Form CR · copy for the coordinator</span>
                </div>
                <div className="cf-row">
                  <span className="cf-k">Student</span>
                  <span className="cf-v">
                    {[
                      student?.fullName,
                      student?.studentId || 'no student ID',
                      [student?.major, student?.currentSemester != null && `semester ${student.currentSemester}`].filter(Boolean).join(', ')
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                <div className="cf-row">
                  <span className="cf-k">Advising reason</span>
                  <span className="cf-v">{request.studentAdvising?.advisingReason || '—'}</span>
                </div>
                <div className="cf-row">
                  <span className="cf-k">Course</span>
                  <span className="cf-v">
                    {[course?.courseCode, course?.courseName, course?.creditHours != null && `${course.creditHours} h`].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <div className="cf-row">
                  <span className="cf-k">Offered in</span>
                  <span className="cf-v">{course?.offeringSeason?.join(', ') || 'Not set'}</span>
                </div>
                <div className="cf-row tall">
                  <span className="cf-k">Reason</span>
                  <span className="cf-v rrq-text">{request.reason || '—'}</span>
                </div>
                <div className="cf-sign">
                  <span>
                    <span className="cf-k">Requested by</span>
                    <span className="cf-v sig">{request.advisor?.fullName || 'Unknown advisor'}</span>
                  </span>
                  <span>
                    <span className="cf-k">Date</span>
                    <span className="cf-v">{when(request.submittedAt)}</span>
                  </span>
                  <span>
                    <span className="cf-k">Decision</span>
                    {pending ? (
                      <span className="cf-v cf-empty">your stamp goes here</span>
                    ) : (
                      <span className="cf-v cf-st">
                        <Stamp status={request.status} />
                      </span>
                    )}
                  </span>
                </div>
                {student?.id && (
                  <div className="row rrq-links">
                    <Link className="btn sm" to={`/coordinator/people/${student.id}`}>
                      Advising details →
                    </Link>
                    <Link className="btn sm" to={`/coordinator/people/${student.id}/records`}>
                      Academic history →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </section>
          {pending ? (
            <DecisionPane
              id="removal"
              approveText={approveText}
              rejectText={`${code} stays mandatory.`}
              placeholder="Why you approved or rejected. The advisor and student see it."
              onDecide={decide}
            />
          ) : (
            <DecidedPane
              receipt={{
                title: 'Course removal decision',
                number: `No. ${String(request.id).slice(-6).toUpperCase()}`,
                rows: [
                  ['Course', code],
                  ['Result', request.status === 'Approved' ? `${code} is no longer mandatory` : `${code} stays mandatory`],
                  ['Decided on', when(request.respondedAt)]
                ],
                signature: request.respondedBy ? { name: request.respondedBy.fullName, role: 'Coordinator' } : null,
                stamp: { status: request.status, tone: request.status === 'Approved' ? 'g' : 'r', text: request.status.toUpperCase() }
              }}
              note={request.responseNote}
              foot={`${request.advisor?.fullName || 'The advisor'} and ${first} got an alert with this decision.`}
            />
          )}
        </Split>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
