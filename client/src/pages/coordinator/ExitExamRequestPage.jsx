import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Slip from '../../components/paper/Slip.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import Fold from '../../components/paper/Fold.jsx';
import { ConfirmWindow, CourseCard, DecidedPane, Split, StudentFold, firstName } from '../../components/requests/Decide.jsx';
import { LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { academicHistoryApi } from '../../services/academicHistoryApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';

const BACK = '/coordinator/inbox/exit-exams';
const when = (value) => (value ? `${formatDay(value)}, ${formatTime(value)}` : '—');
const idOf = (value) => String(value?._id ?? value?.id ?? value ?? '');

function failedAttempts(history, courseId) {
  const rows = Array.isArray(history?.completed) ? history.completed : [];
  return rows
    .filter((entry) => entry.passed === false && idOf(entry.course) === courseId)
    .sort((a, b) => (a.academicYear || 0) - (b.academicYear || 0))
    .map((entry) => `${entry.season} ${entry.academicYear}: ${entry.grade || 'F'}`);
}

export default function ExitExamRequestPage() {
  const { requestId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [extra, setExtra] = useState({ summary: null, history: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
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

  const studentId = idOf(view.data?.student);
  useEffect(() => {
    if (!studentId) return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([studentsApi.advisingSummary(studentId, options).catch(() => null), academicHistoryApi.get(studentId, options).catch(() => null)]).then(
      ([summary, history]) => {
        if (!controller.signal.aborted) setExtra({ summary, history });
      }
    );
    return () => controller.abort();
  }, [studentId]);

  useEffect(() => setNotice(''), [requestId]);

  const request = view.data;
  const course = request?.course;
  const code = course?.courseCode || 'the course';
  const first = firstName(request?.student?.fullName);
  const advisor = request?.advisor?.fullName || 'The advisor';
  const advFirst = firstName(request?.advisor?.fullName, 'The advisor');
  const placement = request?.placement;
  const pending = request?.status === 'Pending';
  const closeToast = useCallback(() => setToast(''), []);

  const decide = async (decision, responseNote) => {
    let result;
    try {
      result = await exitExamsApi.decide(requestId, { decision, responseNote });
    } catch (err) {
      if (err.status === 409 || err.status === 404) {
        setConfirm(null);
        setNotice(err.message);
        setReloadKey((k) => k + 1);
        return;
      }
      throw err;
    }
    setConfirm(null);
    setView({ status: 'ready', data: { ...request, ...result, student: request.student, placement: request.placement }, error: null });
    setToast(`${decision === 'Approved' ? 'Approved' : 'Rejected'}. ${advFirst} and ${first} were told.`);
  };

  const seasons = course?.offeringSeason || [];
  const notOffered = placement
    ? placement.terms
        .filter((t) => !t.offered)
        .map((t) => t.season)
        .concat(placement.missingSeasons || [])
    : [];
  const attempts = failedAttempts(extra.history, idOf(course));
  const facts = [attempts.join(' · '), seasons.length ? `offered in ${seasons.join(' and ')}${seasons.length === 1 ? ' only' : ''}` : 'offered every term']
    .filter(Boolean)
    .join(' · ');

  const requestFold = request && (
    <Fold
      id={pending ? 'exit.pend.req' : 'exit.done.req'}
      title="The request"
      summary={[code, `${first}'s only failed course`, pending && notOffered.length ? `not offered in ${notOffered.join(' or ')}` : null]
        .filter(Boolean)
        .join(' · ')}
    >
      <div className={`dq-eeg ${placement ? '' : 'one'}`.trim()}>
        <div className="dq-stk">
          <CourseCard
            code={code}
            title={[course?.courseName, course?.creditHours != null && `${course.creditHours} hours`].filter(Boolean).join(' · ')}
            lines={[`${first}'s only remaining failed course`, facts]}
          />
          <Slip head={`Why it can't be placed · ${advisor} · ${formatDay(request.submittedAt)}`}>{request.justification || '—'}</Slip>
        </div>
        {placement && (
          <WhatHappens
            title="Where it could go · the next 3 terms"
            items={[
              ...placement.terms.map((t) => ({ kind: t.offered ? 'y' : 'n', text: `${t.season} ${t.year} · ${t.offered ? 'offered' : 'not offered'}` })),
              ...(placement.missingSeasons || []).map((season) => ({ kind: 'n', text: `No upcoming ${season} term` }))
            ]}
            footnote="Checked against the terms on file now."
          />
        )}
      </div>
    </Fold>
  );

  const studentFold = request && (
    <StudentFold
      foldId={pending ? 'exit.pend.stu' : 'exit.done.stu'}
      student={request.student}
      summary={extra.summary}
      advisorName={request.advisor?.fullName}
    />
  );

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'EXIT_EXAM_REQUEST']}
      backTo={BACK}
      onBack={(goToInbox) => (cameFromApp ? navigate(-1) : goToInbox())}
      help="Approve only when the course really can't be placed in the next Winter, Spring or Summer term. Your note goes to the advisor and the student."
    >
      <PageHead
        title="Exit-exam request"
        chip={request && <span className={statusChipClass(request.status)}>{request.status}</span>}
        subtitle={
          request
            ? `${request.student?.fullName || 'Unknown student'} · ${request.student?.studentId || 'no student ID'} · from ${advisor} · ${when(request.submittedAt)}`
            : 'An exit-exam request.'
        }
        actions={
          pending ? (
            <>
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setConfirm('Rejected')}>
                Reject…
              </button>
              <button type="button" className="btn pri" aria-haspopup="dialog" onClick={() => setConfirm('Approved')}>
                Approve…
              </button>
            </>
          ) : undefined
        }
        box={
          request &&
          (pending ? (
            <NextBox> approve or reject, with a note.</NextBox>
          ) : (
            <NextBox turn={false} icon="check">
              {request.status === 'Approved'
                ? `Approved. ${first}'s plan can use an exit exam for ${code}.`
                : `Rejected. ${advFirst} must place ${code} in a term.`}
            </NextBox>
          ))
        }
      />

      {view.status === 'loading' && <LoadingWindow title="Exit-exam request" text="Loading the request" />}
      {view.status === 'error' && <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo={BACK} backLabel="Requests inbox" />}

      {notice && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {view.status === 'ready' &&
        (pending ? (
          <section className="win dq-win" aria-label="The request">
            {requestFold}
            {studentFold}
          </section>
        ) : (
          <Split decided>
            <section className="win" aria-label="The request">
              {requestFold}
              {studentFold}
            </section>
            <DecidedPane
              receipt={{
                title: 'Exit-exam decision',
                number: `No. ${String(request.id).slice(-6).toUpperCase()}`,
                rows: [
                  ['Course', code],
                  ['Result', request.status === 'Approved' ? `An exit exam can stand in for ${code}` : `${code} must be placed in a term`],
                  ['Decided on', when(request.respondedAt)]
                ],
                signature: request.respondedBy ? { name: request.respondedBy.fullName, role: 'Coordinator' } : null,
                stamp: { status: request.status, text: request.status.toUpperCase() }
              }}
              note={request.responseNote}
              foot={`${advisor} and ${first} got an alert with this decision.`}
            />
          </Split>
        ))}

      {confirm && (
        <ConfirmWindow
          id="exit"
          title={`${confirm === 'Approved' ? 'Approve' : 'Reject'} the exit exam for ${code}?`}
          items={
            confirm === 'Approved'
              ? [
                  { kind: 'y', text: `${advisor} can use an exit exam for ${code} in ${first}'s graduation plan` },
                  { kind: 'y', text: `${advFirst} and ${first} get an alert with your decision and note` },
                  { kind: 'd', text: 'It is recorded with your name' }
                ]
              : [
                  { kind: 'n', text: `${code} must be placed in a term before ${first}'s plan can be submitted` },
                  { kind: 'y', text: `${advFirst} and ${first} get an alert with your decision and note` },
                  { kind: 'd', text: `${advFirst} can send a new request later` }
                ]
          }
          footnote="This can't be undone."
          placeholder={`Why you approved or rejected. ${advFirst} and ${first} see it.`}
          okLabel={confirm === 'Approved' ? 'Approve' : 'Reject request'}
          okTone={confirm === 'Approved' ? 'pri' : 'dan'}
          onClose={() => setConfirm(null)}
          onDecide={(note) => decide(confirm, note)}
        />
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
