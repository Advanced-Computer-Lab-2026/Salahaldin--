import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { exitExamsApi } from '../../services/requestsApi.js';

/*
 * Advisor: request an exit exam (req 108) for an advising student who has exactly one remaining failed
 * course that cannot be repeated before graduation. The page asks the server which course that is (or why
 * none can be requested) as soon as a student is picked, so the form never offers an impossible request.
 * Opened from Plans & requests, or from a student's advising details (?student=<id>).
 */

const MIN = 20;
const MAX = 1000;

export default function NewExitExamPage() {
  const { user } = useAuth();
  const myId = user?.id ?? user?._id;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const studentId = searchParams.get('student') || '';
  const summaryRef = useRef(null);

  const [students, setStudents] = useState({ status: 'loading', list: [], error: '' });
  const [check, setCheck] = useState({ status: 'idle', data: null, error: '' });
  const [justification, setJustification] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdvisingStudents({}, { signal: controller.signal })
      .then((result) => setStudents({ status: 'ready', list: result.students, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setStudents({ status: 'error', list: [], error: err.message });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!studentId) {
      setCheck({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setCheck({ status: 'loading', data: null, error: '' });
    exitExamsApi
      .eligibility(studentId, { signal: controller.signal })
      .then((data) => setCheck({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setCheck({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId]);

  const [mine, others] = useMemo(() => {
    const sorted = [...students.list].sort((a, b) => a.fullName.localeCompare(b.fullName));
    return [
      sorted.filter((s) => myId && s.assignedAdvisor?.id === myId),
      sorted.filter((s) => !(myId && s.assignedAdvisor?.id === myId))
    ];
  }, [students.list, myId]);

  const pickStudent = (id) => {
    setErrors({});
    setServerError('');
    setSearchParams(id ? { student: id } : {}, { replace: true });
  };

  const eligible = check.status === 'ready' && check.data.eligible;
  const course = eligible ? check.data.failedCourses[0] : null;
  const disabledReason = !studentId
    ? 'Pick a student first.'
    : check.status === 'error'
      ? 'The student’s failed courses could not be checked.'
      : check.status !== 'ready'
        ? 'Checking the student’s failed courses…'
        : !eligible
          ? check.data.reason
          : '';

  const submit = async (event) => {
    event.preventDefault();
    setServerError('');
    const next = {};
    const text = justification.trim();
    if (!studentId) next.student = 'Pick the advising student.';
    if (text.length < MIN) next.justification = `Explain in at least ${MIN} characters why ${course?.courseCode || 'the course'} cannot be placed in the next Winter, Spring or Summer term.`;
    else if (text.length > MAX) next.justification = `Shorten the explanation to ${MAX} characters or fewer.`;
    setErrors(next);
    if (Object.keys(next).length > 0 || !eligible) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setBusy(true);
    try {
      const created = await exitExamsApi.create({ studentId, courseId: course.id, justification: text });
      navigate(`/advisor/plans/exit-exams/${created.id}`, { replace: true });
    } catch (err) {
      setServerError(err.message);
      requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  const fieldErrors = [
    errors.student && { id: 'exit-student', text: errors.student },
    errors.justification && { id: 'exit-justification', text: errors.justification }
  ].filter(Boolean);

  return (
    <Shell
      path={['ADVISOR', 'PLANS_AND_REQUESTS', 'REQUEST_EXIT_EXAM']}
      backTo="/advisor/plans?tab=exit-exams"
      tip="An exit exam is only possible when the student has exactly one remaining failed course."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'STUDENT', value: check.data?.student ? check.data.student.fullName : '–' }
      ]}
    >
      <PageHead title="Request an exit exam" subtitle="For an advising student's one remaining failed course that cannot be repeated before graduation." />

      <form className="col" style={{ gap: 18 }} onSubmit={submit} noValidate>
        <ErrorSummary ref={summaryRef} fieldErrors={fieldErrors} messages={[serverError]} />

        <Window title="1. Student" icon="user">
          <Field
            id="exit-student"
            label="Advising student"
            as="select"
            value={studentId}
            onChange={(event) => pickStudent(event.target.value)}
            disabled={students.status !== 'ready'}
            error={errors.student}
            help={
              students.status === 'loading'
                ? 'Loading advising students…'
                : students.status === 'error'
                  ? `The student list could not be loaded: ${students.error}`
                  : 'Your assigned students are listed first.'
            }
          >
            <option value="">Pick a student</option>
            {studentId && students.status === 'ready' && !students.list.some((s) => s.id === studentId) && (
              <option value={studentId}>Selected student</option>
            )}
            {mine.length > 0 && (
              <optgroup label="My assigned students">
                {mine.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} · {s.studentId}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Other advising students">
              {others.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} · {s.studentId}
                </option>
              ))}
            </optgroup>
          </Field>
        </Window>

        <Window title="2. Failed course" icon="book">
          {!studentId && <span className="mut">Pick a student to see their remaining failed courses.</span>}
          {check.status === 'loading' && (
            <p className="px" role="status" style={{ margin: 0, fontSize: 12 }}>
              Checking failed courses
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          )}
          {check.status === 'error' && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{check.error}</span>
            </div>
          )}
          {check.status === 'ready' && (
            <div className="col" style={{ gap: 12 }}>
              {check.data.failedCourses.length > 0 && (
                <ul className="col" style={{ margin: 0, paddingLeft: 22, gap: 6 }}>
                  {check.data.failedCourses.map((c) => (
                    <li key={c.id}>
                      <b style={{ fontWeight: 400 }}>{c.courseCode}</b> · {c.courseName} ({c.creditHours ?? '—'} credit hours) ·{' '}
                      {c.reasons.join(' and ').toLowerCase()} · offered in {c.offeringSeason.join(', ') || 'no season'}
                    </li>
                  ))}
                </ul>
              )}
              {eligible ? (
                <div className="alert ok" role="status">
                  <i className="ic ic-check lg" aria-hidden="true" />
                  <span>
                    The exit exam will be for <b style={{ fontWeight: 400 }}>{course.courseCode}</b>, the student's only remaining failed course.
                  </span>
                </div>
              ) : (
                <div className="alert warn" role="status">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <span>{check.data.reason}</span>
                </div>
              )}
            </div>
          )}
        </Window>

        <Window
          title="3. Why it cannot be placed"
          icon="file"
          footer={
            <>
              {disabledReason ? <span className="mut">{disabledReason}</span> : <span className="mut">The Coordinator approves or rejects the request.</span>}
              <span className="sp" />
              <button type="button" className="btn" onClick={() => navigate('/advisor/plans?tab=exit-exams')} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn pri" disabled={busy || Boolean(disabledReason)}>
                <i className="ic ic-check" aria-hidden="true" />
                {busy ? 'Sending…' : 'Send request'}
              </button>
            </>
          }
        >
          <Field
            id="exit-justification"
            label="Explanation"
            as="textarea"
            rows={5}
            maxLength={MAX}
            value={justification}
            onChange={(event) => {
              setJustification(event.target.value);
              if (errors.justification) setErrors((current) => ({ ...current, justification: undefined }));
            }}
            disabled={!eligible}
            error={errors.justification}
            help={`Say why the course cannot go in the next Winter, Spring or Summer term, for example it is not offered or no valid placement remains. ${justification.trim().length}/${MAX} characters, at least ${MIN}.`}
          />
        </Window>
      </form>
    </Shell>
  );
}
