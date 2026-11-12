import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { academicHistoryApi } from '../../services/academicHistoryApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { exitExamsApi } from '../../services/exitExamsApi.js';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { normalizeHistory } from '../../utils/academicHistory.js';
import { termName } from '../../utils/academicTerms.js';
import { courseField, hoursByTerm, nextTerms, termField, termsFor, validatePlan } from '../../utils/graduationPlan.js';
import './GraduationPlanPage.css';

// req 103 (Advisor): create a graduation plan for one advising student, assigning every remaining course to the
// next Winter, Spring or Summer term. Remaining courses come from the academic history (req 54) without the
// electives (none is forced), the per-term credit-hour allowance from the advising summary (req 59), the terms
// from the academic calendar, and an approved exit exam (req 108-109) from the exit-exam eligibility data.
// The server (GraduationPlanService) checks the same rules again when the plan is saved.
// /advisor/students/:studentId/graduation-plan

const PREREQ_CHIP = { passed: 'green', taking: 'blue', missing: 'amber' };
const PREREQ_WORD = { passed: 'passed', taking: 'taking now', missing: 'still to take' };

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">{title}</b>
        <span>{message}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GraduationPlanPage() {
  const { studentId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [openedDirectly] = useState(location.key === 'default');
  const [load, setLoad] = useState({ status: 'loading', history: null, summary: null, terms: [], exitExams: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  // { [courseId]: termId } — the plan being built.
  const [assignments, setAssignments] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const [saved, setSaved] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const unsaved = useUnsavedChanges(saved ? {} : assignments, 'this graduation plan');
  const summaryRef = useRef(null);
  // Bumped after every failed Save; focusing in an effect waits until the summary has rendered.
  const [failedSaves, setFailedSaves] = useState(0);
  useEffect(() => {
    if (failedSaves) summaryRef.current?.focus();
  }, [failedSaves]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setLoad((prev) => ({ ...prev, status: 'loading', error: '' }));
    Promise.all([
      academicHistoryApi.get(studentId, { signal }),
      studentsApi.advisingSummary(studentId, { signal }),
      academicTermsApi.list({ signal }),
      exitExamsApi.eligibility(studentId, { signal })
    ])
      .then(([history, summary, terms, exitExam]) =>
        setLoad({
          status: 'ready',
          history: normalizeHistory(history),
          summary,
          terms: Array.isArray(terms) ? terms : [],
          exitExams: Array.isArray(exitExam?.requests) ? exitExam.requests : [],
          error: ''
        })
      )
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // Both the academic history (404 "Advising student not found") and the advising summary (400 "...advising
        // students only") refuse normal students, whichever answers first: say so plainly instead.
        const notAdvising =
          (err.status === 404 && /advising student not found/i.test(err.message)) ||
          (err.status === 400 && /advising students only/i.test(err.message));
        setLoad({
          status: notAdvising ? 'not-advising' : 'error',
          history: null,
          summary: null,
          terms: [],
          exitExams: [],
          error: notAdvising ? 'Graduation plans are for advising students. This student is a normal student, so there is nothing to plan.' : err.message
        });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  // Kept stable between renders, so validatePlan only runs again when the plan or the data changes.
  // Everything not passed and not being taken, electives included: an elective can be a prerequisite.
  const unfinishedIds = useMemo(() => new Set((load.history?.remaining || []).map((c) => c.id)), [load.history]);
  // Only the non-electives must be planned: the catalogue cannot say which electives count towards graduation.
  const remaining = useMemo(() => (load.history?.remaining || []).filter((c) => c.type !== 'Elective'), [load.history]);
  const terms = useMemo(() => nextTerms(load.terms), [load.terms]);
  // An approved exit exam replaces the single failed course it covers, so that course needs no term (req 103).
  // Only counts while the course is still one of the remaining ones.
  const approvedExitExam = useMemo(
    () => load.exitExams.find((r) => r.status === 'Approved' && remaining.some((c) => c.id === r.course?.id)) || null,
    [load.exitExams, remaining]
  );
  const exitExamCourseId = approvedExitExam?.course?.id || null;
  const limit = load.summary?.allowance?.allowedHours ?? null;
  const student = load.summary?.student || load.history?.student || {};
  const totals = hoursByTerm(remaining, assignments);
  // The course an approved exit exam covers needs no term, so it is not counted as one still to place.
  const toPlaceCount = remaining.filter((c) => c.id !== exitExamCourseId).length;
  const assignedCount = remaining.filter((c) => assignments[c.id]).length;
  const remainingHours = remaining.reduce((sum, c) => sum + (c.hours || 0), 0);

  const allErrors = useMemo(
    () => validatePlan({ remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds }),
    [remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds]
  );
  // Mistakes in what is already assigned (season, prerequisite order, over the allowance) show at once;
  // "not assigned yet" waits for the first Save, so the page does not open covered in red.
  const errors = submitted
    ? allErrors
    : Object.fromEntries(Object.entries(allErrors).filter(([id]) => !id.startsWith('gp-course-') || assignments[id.slice('gp-course-'.length)]));
  // Summary links follow the page order: the term cards come first, then the courses table.
  const summaryItems = [
    ...terms.map((t) => termField(t._id)),
    ...remaining.map((c) => courseField(c.id))
  ]
    .filter((id) => errors[id])
    .map((id) => ({ id, text: errors[id] }));

  const blockedReason =
    remaining.length === 0
      ? 'This student has no remaining courses, so there is nothing to plan.'
      : terms.length === 0
        ? 'There are no upcoming terms to plan into yet.'
        : '';

  const save = async () => {
    if (saving || blockedReason) return;
    setSubmitted(true);
    setServerError('');
    if (Object.keys(allErrors).length > 0) {
      setFailedSaves((n) => n + 1);
      return;
    }
    setSaving(true);
    try {
      const plan = await graduationPlansApi.create({
        student: studentId,
        courseAssignments: remaining
          .filter((c) => c.id !== exitExamCourseId)
          .map((c) => ({ course: c.id, academicTerm: assignments[c.id] })),
        ...(exitExamCourseId ? { exitExamCourse: exitExamCourseId } : {})
      });
      setSaved(plan || { status: 'Draft' });
      setToast(`The graduation plan for ${student.fullName || 'this student'} was saved as a draft.`);
    } catch (err) {
      // The server lists every rule the plan breaks as one run of sentences: show each on its own line.
      setServerError(err.message.split(/(?<=\.)\s+(?=[A-Z])/).map((sentence, i) => (i === 0 ? `The plan was not saved. ${sentence}` : sentence)));
      setFailedSaves((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  const assign = (courseId, termId) => {
    // A message from the last Save no longer applies once the plan changes.
    setServerError('');
    setAssignments((prev) => {
      const next = { ...prev };
      if (termId) next[courseId] = termId;
      else delete next[courseId];
      return next;
    });
  };

  const columns = [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0,1.4fr)',
      render: (c) => (
        <>
          {c.code}
          <span className="sub">{c.name}</span>
          {c.lastAttempt && <span className="chip red plain gp-attempt">{c.lastAttempt}</span>}
        </>
      )
    },
    { key: 'hours', header: 'Hours', width: '80px', render: (c) => c.hours ?? '—' },
    {
      key: 'seasons',
      header: 'Offered in',
      width: '150px',
      render: (c) => (c.seasons.length ? c.seasons.join(' · ') : <span className="mut">Any season</span>)
    },
    {
      key: 'prereq',
      header: 'Prerequisites',
      width: 'minmax(0,1fr)',
      render: (c) =>
        c.prerequisites.length ? (
          <span className="gp-prereqs">
            {c.prerequisites.map((p) => (
              <span key={p.id} className={`chip plain ${PREREQ_CHIP[p.status] || ''}`.trim()} title={PREREQ_WORD[p.status]}>
                {p.code} · {PREREQ_WORD[p.status]}
              </span>
            ))}
          </span>
        ) : (
          <span className="mut">None</span>
        )
    },
    {
      key: 'term',
      header: 'Term',
      width: '260px',
      render: (c) => {
        const options = termsFor(c, terms);
        const error = errors[courseField(c.id)];
        if (c.id === exitExamCourseId) return <span className="chip green">Exit exam</span>;
        return (
          <div className={`field ${error ? 'err' : ''}`.trim()}>
            <select
              id={courseField(c.id)}
              aria-label={`Term for ${c.code}`}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${courseField(c.id)}-err` : undefined}
              value={assignments[c.id] || ''}
              onChange={(event) => assign(c.id, event.target.value)}
              disabled={options.length === 0 || Boolean(saved)}
            >
              <option value="">{options.length ? 'Choose a term' : 'No upcoming term offers it'}</option>
              {options.map((t) => (
                <option key={t._id} value={t._id}>
                  {termName(t)}
                </option>
              ))}
            </select>
            {error && (
              <span id={`${courseField(c.id)}-err`} className="msg-err">
                <i className="ic ic-warn" aria-hidden="true" />
                {error}
              </span>
            )}
          </div>
        );
      }
    }
  ];

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', 'GRADUATION_PLAN']}
      backTo={openedDirectly ? `/advisor/students/${studentId}` : undefined}
      onBack={unsaved.guard}
      tip="Pick a term for every remaining course. Each term only lists the seasons the course is offered in."
      keybar={[
        { label: 'STUDENT', value: student.studentId || '–' },
        { label: 'ASSIGNED', value: load.status === 'ready' ? `${assignedCount} of ${toPlaceCount}` : '–' },
        { label: 'ALLOWANCE', value: Number.isFinite(limit) ? `${limit} hrs a term` : '–' }
      ]}
    >
      <PageHead
        title="New graduation plan"
        subtitle={
          student.fullName
            ? [student.fullName, student.studentId, student.major].filter(Boolean).join(' · ')
            : 'Assign every remaining course to an upcoming term.'
        }
      />
      <StudentRecordTabs studentId={studentId} current="plan" isAdvising />

      {load.status === 'error' && <ErrorAlert title="Could not load the plan data" message={load.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {load.status === 'not-advising' && (
        <Window title="Graduation plan" icon="grad">
          <div className="empty">
            <b className="px">Not an advising student</b>
            <br />
            {load.error}
          </div>
        </Window>
      )}

      {load.status === 'loading' && (
        <Window title="Graduation plan" icon="grad">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {load.status === 'ready' && (
        <div className="col gp-plan" {...unsaved.formProps}>
          <ErrorSummary ref={summaryRef} fieldErrors={summaryItems} messages={[serverError].flat()} />

          {saved && (
            <div className="alert ok" role="status">
              <i className="ic ic-check lg" aria-hidden="true" />
              <div className="row wrap" style={{ gap: 12 }}>
                <span className="stamp green">Draft saved</span>
                <span>The plan is saved as a draft. You can still edit or delete it until it is submitted.</span>
              </div>
            </div>
          )}

          <div className="g4">
            <div className="kpi">
              <span>Remaining courses</span>
              <b>{remaining.length}</b>
              <small>{remainingHours} credit hours</small>
            </div>
            <div className="kpi">
              <span>Assigned</span>
              <b>
                {assignedCount}/{toPlaceCount}
              </b>
              <small>{assignedCount === toPlaceCount ?'Every course has a term' : 'Courses still to place'}</small>
            </div>
            <div className="kpi">
              <span>Allowance</span>
              <b>{Number.isFinite(limit) ? limit : '—'}</b>
              <small>{load.summary?.allowance?.rule || 'Credit hours per term'}</small>
            </div>
            <div className="kpi">
              <span>Plan terms</span>
              <b>{terms.length}</b>
              <small>{terms.length ? terms.map(termName).join(', ') : 'None created yet'}</small>
            </div>
          </div>

          {terms.length === 0 && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>There is no upcoming Winter, Spring or Summer term yet. The Administrator creates them under Academic terms (req 16).</div>
            </div>
          )}

          <Window title="Planned terms" icon="cal" bodyClassName="win-b">
            <div className="gp-terms">
              {terms.map((t) => {
                const hours = totals[t._id] || 0;
                const over = Number.isFinite(limit) && hours > limit;
                const courses = remaining.filter((c) => assignments[c.id] === t._id);
                const termError = errors[termField(t._id)];
                return (
                  <section key={t._id} id={termField(t._id)} tabIndex={-1} className="win in gp-term" aria-label={termName(t)}>
                    <div className="win-t">
                      <span className="t">{termName(t)}</span>
                    </div>
                    <div className="win-b col" style={{ gap: 10 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <b className="px">
                          {hours}
                          {Number.isFinite(limit) ? ` / ${limit}` : ''} hrs
                        </b>
                        {over && <span className="chip red">Over the allowance</span>}
                      </div>
                      {Number.isFinite(limit) && (
                        <div className={`bar ${over ? 'd' : hours >= limit ? 'w' : ''}`.trim()} aria-hidden="true">
                          <i style={{ width: `${Math.min(100, (hours / limit) * 100)}%` }} />
                        </div>
                      )}
                      {termError && (
                        <span className="msg-err">
                          <i className="ic ic-warn" aria-hidden="true" />
                          {termError}
                        </span>
                      )}
                      {courses.length ? (
                        <div className="row wrap" style={{ gap: 6 }}>
                          {courses.map((c) => (
                            <span key={c.id} className="tag">
                              {c.code}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="mut">No courses yet</span>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </Window>

          <Window
            title="Remaining courses"
            icon="book"
            bodyClassName="win-b col"
            footer={<span className="mut">{`${assignedCount} of ${toPlaceCount} courses assigned`}</span>}
          >
            <DataTable
              label="Remaining courses"
              className="gp-table"
              columns={columns}
              rows={remaining}
              getRowKey={(c) => c.id}
              emptyTitle="Nothing left"
              emptyMessage="This student has no remaining courses, so there is nothing to plan."
            />
          </Window>

          <Window title="Exit exam" icon="file">
            {approvedExitExam ? (
              <p style={{ margin: 0 }}>
                The approved exit exam replaces <b>{remaining.find((c) => c.id === exitExamCourseId)?.code}</b>, so that course needs no term.
              </p>
            ) : (
              <p className="mut" style={{ margin: 0 }}>
                No approved exit exam for this student. With one, it would replace the single failed course it covers, and that
                course would need no term.
              </p>
            )}
          </Window>

          {/* Text never sits directly on the teal desktop (THEME 3.1), so the action bar is a paper strip. */}
          <div className="win">
            <div className="win-b row wrap gp-actions">
              <Link
                className="btn"
                to={`/advisor/students/${studentId}`}
                onClick={unsaved.guardLink(() => navigate(`/advisor/students/${studentId}`))}
              >
                Cancel
              </Link>
              <span className="sp" />
              {blockedReason && <span className="help">{blockedReason}</span>}
              {saved && <span className="help">Saved as a draft.</span>}
              <button type="button" className="btn pri" onClick={save} disabled={saving || Boolean(blockedReason) || Boolean(saved)}>
                <i className="ic ic-disk" aria-hidden="true" />
                {saving ? 'Saving…' : saved ? 'Saved' : 'Save draft'}
              </button>
            </div>
          </div>
        </div>
      )}

      {unsaved.dialog}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
