import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

/*
 * Advisor: request an exit exam for an advising student (req 108). Allowed only when the student has exactly one
 * remaining failed course that cannot be repeated before graduation. The server says which course that is, or
 * why no request is possible, so the form only appears when a request can really be sent. The request names the
 * course and explains why it cannot be placed in the next Winter, Spring or Summer term. A placement check lists those
 * three terms and whether the course is offered in each, so the Advisor sees what the explanation has to answer. Every request already
 * sent for the student is listed with its status and, once decided, the Coordinator's response.
 */

const MIN = 20;
const MAX = 1000;
const FIELD_ID = 'exit-justification';

const attemptText = (attempt) => `${attempt.season} ${attempt.academicYear}: ${attempt.grade}`;
const termText = (term) => `${term.season} ${term.year}`;

// The placement check in one sentence, for the alert above the explanation.
function placementText(code, placement) {
  const offered = placement.terms.filter((term) => term.offered);
  const missing = placement.missingSeasons.length
    ? ` No upcoming ${placement.missingSeasons.join(' or ')} term is set up yet.`
    : '';
  if (offered.length === 0) {
    return `${code} is not offered in any of the next terms, so it cannot be repeated there.${missing}`;
  }
  return `${code} is offered in ${offered.map(termText).join(', ')}. Explain why no valid placement remains there, for example the student graduates before it or the credit-hour allowance is full.${missing}`;
}

export default function ExitExamPage() {
  const { studentId } = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [justification, setJustification] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const summaryRef = useRef(null);
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ status: current.data ? 'ready' : 'loading', data: current.data, error: '' }));
    exitExamsApi
      .eligibility(studentId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const data = view.data;
  const student = data?.student;
  const course = data?.eligible ? data.failedCourses[0] : null;
  const studentLine = student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–';

  const submit = async (event) => {
    event.preventDefault();
    setServerError('');
    const text = justification.trim();
    const problem =
      text.length < MIN
        ? `Explain in at least ${MIN} characters why ${course.courseCode} cannot be placed in the next Winter, Spring or Summer term.`
        : text.length > MAX
          ? `Shorten the explanation to ${MAX} characters or fewer.`
          : '';
    setFieldError(problem);
    if (problem) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setBusy(true);
    try {
      await exitExamsApi.create({ studentId, courseId: course.id, justification: text });
      setJustification('');
      setToast(`Exit-exam request for ${course.courseCode} sent. The Coordinator has been notified.`);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setServerError(err.message);
      // The student's situation changed (e.g. another request was sent): show the current state.
      if (err.status === 409 || err.status === 400) setReloadKey((key) => key + 1);
      requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', 'EXIT_EXAM']}
      backTo={openedDirectly ? `/advisor/students/${studentId}` : undefined}
      tip="An exit exam is only possible when the student has exactly one remaining failed course."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'STUDENT', value: studentLine },
        { label: 'FAILED', value: data ? String(data.failedCourses.length) : '–' }
      ]}
    >
      <PageHead
        title={student ? `Exit exam · ${student.fullName}` : 'Exit exam'}
        subtitle={
          student
            ? [student.studentId, student.major, student.currentSemester && `Semester ${student.currentSemester}`, 'exit-exam requests']
                .filter(Boolean)
                .join(' · ')
            : "Request an exit exam for an advising student's one remaining failed course."
        }
      />

      <StudentRecordTabs studentId={studentId} current="exam" isAdvising />

      {view.status === 'loading' && (
        <Window title="EXIT_EXAM.DB" icon="file">
          <p className="px" role="status" style={{ margin: 0, fontSize: 13 }}>
            Checking the student&apos;s failed courses
            <span className="cur" style={{ marginLeft: 8 }} />
          </p>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 10 }}>
            <span>{view.error}</span>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && (
        <>
          <Window title="Remaining failed courses" icon="book">
            <div className="col" style={{ gap: 12 }}>
              {data.failedCourses.length === 0 ? (
                <span className="mut">No remaining failed course: every failed or unattended course was passed later or removed.</span>
              ) : (
                <ul className="col" style={{ margin: 0, paddingLeft: 22, gap: 8 }}>
                  {data.failedCourses.map((c) => (
                    <li key={c.id}>
                      <b style={{ fontWeight: 400 }}>{c.courseCode}</b> · {c.courseName} · {c.creditHours ?? '—'} credit hours ·{' '}
                      {c.reasons.join(' and ').toLowerCase()} · offered in {c.offeringSeason.join(', ') || 'no season'}
                      <span className="mut" style={{ display: 'block' }}>
                        Attempts: {c.attempts.map(attemptText).join('; ')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {data.eligible ? (
                <div className="alert ok" role="status">
                  <i className="ic ic-check lg" aria-hidden="true" />
                  <span>
                    The exit exam would be for <b style={{ fontWeight: 400 }}>{course.courseCode}</b>, the student&apos;s only remaining
                    failed course.
                  </span>
                </div>
              ) : (
                <div className="alert warn" role="status">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <span>{data.reason}</span>
                </div>
              )}
            </div>
          </Window>

          {data.eligible && (
            <form onSubmit={submit} noValidate>
              <Window
                title={`Request an exit exam for ${course.courseCode}`}
                icon="file"
                footer={
                  <>
                    <span className="mut">The Coordinator approves or rejects the request.</span>
                    <span className="sp" />
                    <button type="submit" className="btn pri" disabled={busy}>
                      <i className="ic ic-check" aria-hidden="true" />
                      {busy ? 'Sending…' : 'Send request'}
                    </button>
                  </>
                }
              >
                <div className="col" style={{ gap: 12 }}>
                  <ErrorSummary
                    ref={summaryRef}
                    fieldErrors={fieldError ? [{ id: FIELD_ID, text: fieldError }] : []}
                    messages={[serverError]}
                  />
                  <dl className="dl">
                    <dt>Course</dt>
                    <dd>
                      {course.courseCode} · {course.courseName}
                    </dd>
                    <dt>Offered in</dt>
                    <dd>{course.offeringSeason.join(', ') || 'Any season'}</dd>
                    {data.placement?.terms.map((term) => (
                      <PlacementRow key={term.id} term={term} />
                    ))}
                  </dl>
                  {data.placement && (
                    <div className={`alert ${data.placement.offeredInNextTerms ? 'warn' : 'info'}`} role="status">
                      <i className={`ic ${data.placement.offeredInNextTerms ? 'ic-warn' : 'ic-cal'} lg`} aria-hidden="true" />
                      <span>{placementText(course.courseCode, data.placement)}</span>
                    </div>
                  )}
                  <Field
                    id={FIELD_ID}
                    label="Why it cannot be placed in the next Winter, Spring or Summer term"
                    as="textarea"
                    rows={5}
                    maxLength={MAX}
                    value={justification}
                    onChange={(event) => {
                      setJustification(event.target.value);
                      if (fieldError) setFieldError('');
                    }}
                    error={fieldError}
                    help={`For example, the course is not offered in those terms or no valid placement remains. ${
                      justification.trim().length
                    }/${MAX} characters, at least ${MIN}.`}
                  />
                </div>
              </Window>
            </form>
          )}

          {!data.eligible && serverError && (
            <ErrorSummary ref={summaryRef} messages={[serverError]} />
          )}

          <Window title="Exit-exam requests" icon="list">
            {data.requests.length === 0 ? (
              <span className="mut">No exit-exam request has been sent for this student.</span>
            ) : (
              <div className="col" style={{ gap: 18 }}>
                {data.requests.map((request) => (
                  <div key={request.id} className="col" style={{ gap: 8 }}>
                    <div className="row wrap" style={{ gap: 10 }}>
                      <span className={statusChipClass(request.status)}>{request.status}</span>
                      <b style={{ fontWeight: 400 }}>{request.course?.courseCode || 'Deleted course'}</b>
                      <span className="mut">
                        Sent {formatDateTime(request.submittedAt)} by {request.advisor?.fullName || 'an advisor'}
                      </span>
                    </div>
                    <dl className="dl">
                      <dt>Explanation</dt>
                      <dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{request.justification}</dd>
                      {request.status !== 'Pending' && (
                        <>
                          <dt>Coordinator</dt>
                          <dd>
                            {request.respondedBy?.fullName || '—'}
                            {request.respondedAt ? ` · ${formatDateTime(request.respondedAt)}` : ''}
                          </dd>
                          <dt>Response note</dt>
                          <dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{request.responseNote || '—'}</dd>
                        </>
                      )}
                    </dl>
                  </div>
                ))}
              </div>
            )}
          </Window>
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}

// One of the next Winter, Spring and Summer terms, and whether the course is offered in it.
function PlacementRow({ term }) {
  return (
    <>
      <dt>{termText(term)}</dt>
      <dd>
        <span className={`chip ${term.offered ? 'amber' : ''}`.trim()}>{term.offered ? 'Offered' : 'Not offered'}</span>
      </dd>
    </>
  );
}
