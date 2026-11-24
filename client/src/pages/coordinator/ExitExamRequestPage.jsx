import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import DecisionPanel from '../../components/requests/DecisionPanel.jsx';
import { DecisionResult, LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

/*
 * One exit-exam request, opened from the Requests inbox (req 109): the failed course, the Advisor's explanation,
 * the student, and whether the course is offered in the next Winter, Spring or Summer term. While it is Pending the
 * Coordinator approves or rejects it with a response note.
 *   Approved: the course may be represented by an exit exam in the student's graduation plan.
 *   Rejected: the Advisor must place the course in a valid term before submitting the plan.
 */

const BACK = '/coordinator/inbox/exit-exams';

export default function ExitExamRequestPage() {
  const { requestId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from the inbox: Back keeps the inbox's search and filters. Opened from a link: Back opens the inbox.
  const [cameFromApp] = useState(location.key !== 'default');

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

  useEffect(() => setNotice(''), [requestId]);

  const request = view.data;
  const code = request?.course?.courseCode || 'the course';
  const name = request?.student?.fullName || 'the student';
  const placement = request?.placement;
  const closeToast = useCallback(() => setToast(''), []);

  const decide = async (decision, responseNote) => {
    let result;
    try {
      result = await exitExamsApi.decide(requestId, { decision, responseNote });
    } catch (err) {
      // Another Coordinator decided it first: show their decision instead of the form.
      if (err.status === 409) {
        setNotice(err.message);
        setReloadKey((k) => k + 1);
      }
      throw err;
    }
    setView({ status: 'ready', data: { ...request, ...result, student: request.student }, error: null });
    setToast(
      decision === 'Approved'
        ? `Approved. An exit exam can replace ${code} in ${name}'s graduation plan.`
        : `Rejected. The advisor must place ${code} in a valid term before submitting the plan.`
    );
  };

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXIT_EXAM_REQUEST']}
      backTo={BACK}
      onBack={(goToInbox) => (cameFromApp ? navigate(-1) : goToInbox())}
      tip="Approve only when the course truly cannot be placed in the next Winter, Spring or Summer term."
      keybar={[
        { label: 'ROLE', value: 'Coordinator' },
        { label: 'REQUEST', value: request ? `${code} · ${request.status}` : '–' }
      ]}
    >
      <PageHead
        title={request ? `Exit exam for ${code}` : 'Exit-exam request'}
        subtitle={request ? `For ${name} · ${request.student?.studentId || 'no student ID'}` : 'An exit-exam request.'}
      />

      {view.status === 'loading' && <LoadingWindow title="EXIT_EXAM_REQUEST.DB" text="Loading the request" />}
      {view.status === 'error' && (
        <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo={BACK} backLabel="Requests inbox" />
      )}

      {view.status === 'ready' && (
        <>
          <div className="row wrap request-chips">
            <span className={statusChipClass(request.status)}>{request.status}</span>
            <span className="mut">Submitted {formatDateTime(request.submittedAt)}</span>
            {request.student?.isActive === false && <span className="chip red">Student account deactivated</span>}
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
                <dd>{request.course.offeringSeason.join(', ') || 'Every term'}</dd>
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

          {placement && (
            <Window title="Next terms" icon="cal">
              <div className="col" style={{ gap: 10 }}>
                <span>Is {code} offered in the next Winter, Spring and Summer term?</span>
                <div className="row wrap" style={{ gap: 8 }}>
                  {placement.terms.map((term) => (
                    <span key={term.id} className={`chip ${term.offered ? 'green' : ''}`.trim()}>
                      {term.season} {term.year}: {term.offered ? 'offered' : 'not offered'}
                    </span>
                  ))}
                  {placement.missingSeasons.map((season) => (
                    <span key={season} className="chip">
                      No upcoming {season} term
                    </span>
                  ))}
                </div>
                <span className="mut">
                  {placement.offeredInNextTerms
                    ? `${code} is offered in at least one of these terms, so the advisor's explanation must say why no valid placement remains.`
                    : `${code} is not offered in any of these terms, so it cannot be repeated before graduation.`}
                </span>
              </div>
            </Window>
          )}

          {notice && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {request.status === 'Pending' ? (
            <DecisionPanel
              idPrefix="exit-exam"
              intro="Approve to let an exit exam replace this course in the student's graduation plan. Reject to make the advisor place it in a term."
              noteHelp="Required. The advisor and the student read this note."
              options={[
                {
                  value: 'Rejected',
                  label: 'Reject',
                  tone: 'dan',
                  icon: 'x',
                  consequence: `The advisor must place ${code} in a valid Winter, Spring or Summer term before submitting ${name}'s graduation plan. This cannot be undone.`
                },
                {
                  value: 'Approved',
                  label: 'Approve',
                  tone: 'ok',
                  icon: 'check',
                  consequence: `${code} can be represented by an exit exam in ${name}'s graduation plan instead of a term. This cannot be undone.`
                }
              ]}
              onDecide={decide}
            />
          ) : (
            <DecisionResult item={request} />
          )}
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
