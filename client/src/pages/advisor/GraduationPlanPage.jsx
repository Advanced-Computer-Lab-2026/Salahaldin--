import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { formatDateTime } from '../../utils/formatDate.js';
import RecordTabs, { RecordSection } from '../../components/RecordTabs.jsx';
import ExitExamPage from './ExitExamPage.jsx';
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

const PREREQ_CHIP = { passed: 'green', taking: 'blue', missing: 'amber' };
const PREREQ_WORD = { passed: 'passed', taking: 'taking now', missing: 'still to take' };

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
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

const sameAssignments = (a, b) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

export default function GraduationPlanPage() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const [load, setLoad] = useState({ status: 'loading', history: null, summary: null, terms: [], exitExams: [], dropped: 0, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [assignments, setAssignments] = useState({});
  const [triedSave, setTriedSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittedPlan, setSubmittedPlan] = useState(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lockedByExisting, setLockedByExisting] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [serverError, setServerError] = useState('');
  const [draft, setDraft] = useState(null);
  const [savedAssignments, setSavedAssignments] = useState({});
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const isClean = sameAssignments(assignments, savedAssignments);
  const unsaved = useUnsavedChanges(isClean ? 'saved' : assignments, 'this graduation plan');
  const summaryRef = useRef(null);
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
      exitExamsApi.eligibility(studentId, { signal }),
      graduationPlansApi.draftFor(studentId, { signal })
    ])
      .then(([history, summary, terms, exitExam, savedDraft]) => {
        const normalized = normalizeHistory(history);
        const planTerms = Array.isArray(terms) ? terms : [];
        const termIds = new Set(nextTerms(planTerms).map((t) => String(t._id)));
        const courseIds = new Set(normalized.remaining.filter((c) => c.type !== 'Elective').map((c) => c.id));
        const kept = {};
        let dropped = 0;
        (savedDraft?.courseAssignments || []).forEach((a) => {
          if (courseIds.has(String(a.course)) && termIds.has(String(a.academicTerm))) kept[String(a.course)] = String(a.academicTerm);
          else dropped += 1;
        });
        setDraft(savedDraft || null);
        setAssignments(kept);
        setSavedAssignments(kept);
        setLoad({
          status: 'ready',
          history: normalized,
          summary,
          terms: planTerms,
          exitExams: Array.isArray(exitExam?.requests) ? exitExam.requests : [],
          dropped,
          error: ''
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        const notAdvising =
          (err.status === 404 && /advising student not found/i.test(err.message)) || (err.status === 400 && /advising students only/i.test(err.message));
        setLoad({
          status: notAdvising ? 'not-advising' : 'error',
          history: null,
          summary: null,
          terms: [],
          exitExams: [],
          code: err.status,
          error: notAdvising ? 'Graduation plans are for advising students. This student is a normal student, so there is nothing to plan.' : err.message
        });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const unfinishedIds = useMemo(() => new Set((load.history?.remaining || []).map((c) => c.id)), [load.history]);
  const remaining = useMemo(() => (load.history?.remaining || []).filter((c) => c.type !== 'Elective'), [load.history]);
  const terms = useMemo(() => nextTerms(load.terms), [load.terms]);
  const approvedExitExam = useMemo(
    () => load.exitExams.find((r) => r.status === 'Approved' && remaining.some((c) => c.id === r.course?.id)) || null,
    [load.exitExams, remaining]
  );
  const exitExamCourseId = approvedExitExam?.course?.id || null;
  const limit = load.summary?.allowance?.allowedHours ?? null;
  const student = load.summary?.student || load.history?.student || {};
  const totals = hoursByTerm(remaining, assignments);
  const toPlaceCount = remaining.filter((c) => c.id !== exitExamCourseId).length;
  const assignedCount = remaining.filter((c) => assignments[c.id]).length;
  const remainingHours = remaining.reduce((sum, c) => sum + (c.hours || 0), 0);

  const allErrors = useMemo(
    () => validatePlan({ remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds }),
    [remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds]
  );
  const errors = useMemo(
    () => validatePlan({ remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds, unfinished: true }),
    [remaining, assignments, terms, limit, exitExamCourseId, unfinishedIds]
  );
  const complete = Object.keys(allErrors).length === 0;
  const unplacedCount = toPlaceCount - remaining.filter((c) => c.id !== exitExamCourseId && assignments[c.id]).length;
  const toFinish = Object.entries(allErrors)
    .filter(([id]) => !errors[id] && !(id.startsWith('gp-course-') && !assignments[id.slice('gp-course-'.length)]))
    .map(([, text]) => text);
  const summaryItems = [...terms.map((t) => termField(t._id)), ...remaining.map((c) => courseField(c.id))]
    .filter((id) => errors[id])
    .map((id) => ({ id, text: errors[id] }));

  const blockedReason =
    remaining.length === 0
      ? 'This student has no remaining courses, so there is nothing to plan.'
      : terms.length === 0
        ? 'There are no upcoming terms to plan into yet.'
        : '';

  const readOnly = Boolean(submittedPlan) || Boolean(lockedByExisting);
  const submitBlockedReason = !draft
    ? 'Save the plan as a draft first.'
    : !isClean
      ? 'Save your changes first: only the saved plan is submitted.'
      : Object.keys(errors).length > 0
        ? 'Fix the problems above first.'
        : !complete
          ? `The draft is unfinished: ${
              unplacedCount > 0 ? `${unplacedCount} ${unplacedCount === 1 ? 'course still needs' : 'courses still need'} a term` : 'it is not complete yet'
            }. Only a complete plan can be submitted.`
          : '';

  const submitPlan = async () => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await graduationPlansApi.submit(draft._id);
      setSubmittedPlan(result || { ...draft, status: 'Submitted', submittedAt: new Date().toISOString() });
      setConfirmSubmit(false);
      setToast(`The graduation plan for ${student.fullName || 'this student'} was submitted to the Coordinator.`);
    } catch (err) {
      if (err.status === 409) {
        setConfirmSubmit(false);
        setLockedByExisting(err.message);
        return;
      }
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = () => {
    setDraft(null);
    setAssignments({});
    setSavedAssignments({});
    setTriedSave(false);
    setServerError('');
    setLoad((prev) => ({ ...prev, dropped: 0 }));
  };

  const deletePlan = async () => {
    setDeleting(true);
    setDeleteError('');
    try {
      await graduationPlansApi.remove(draft._id);
      setConfirmDelete(false);
      startOver();
      setToast(`The draft graduation plan for ${student.fullName || 'this student'} was deleted. You can start a new one.`);
    } catch (err) {
      if (err.status === 409) {
        setConfirmDelete(false);
        setLockedByExisting(err.message);
      } else if (err.status === 404) {
        setConfirmDelete(false);
        startOver();
        setToast('This draft had already been deleted. You can start a new plan.');
      } else {
        setDeleteError(err.message);
      }
    } finally {
      setDeleting(false);
    }
  };

  const save = async () => {
    if (saving || blockedReason || readOnly) return;
    setTriedSave(true);
    setServerError('');
    if (Object.keys(errors).length > 0) {
      setFailedSaves((n) => n + 1);
      return;
    }
    setSaving(true);
    try {
      const plan = {
        courseAssignments: remaining
          .filter((c) => c.id !== exitExamCourseId && assignments[c.id])
          .map((c) => ({ course: c.id, academicTerm: assignments[c.id] })),
        ...(exitExamCourseId ? { exitExamCourse: exitExamCourseId } : {}),
        ...(complete ? {} : { unfinished: true })
      };
      const result = draft ? await graduationPlansApi.update(draft._id, plan) : await graduationPlansApi.create({ student: studentId, ...plan });
      setDraft(result || { _id: draft?._id, status: 'Draft' });
      setSavedAssignments({ ...assignments });
      setLoad((prev) => ({ ...prev, dropped: 0 }));
      const name = student.fullName || 'this student';
      setToast(
        complete
          ? `The graduation plan for ${name} was ${draft ? 'updated' : 'saved as a draft'}. It is complete and can be submitted.`
          : `The unfinished graduation plan for ${name} was ${draft ? 'updated' : 'saved as a private draft'}. Only you can see it until you submit it.`
      );
    } catch (err) {
      if (err.status === 409 && /already has a (submitted|accepted) graduation plan/i.test(err.message)) {
        setLockedByExisting(err.message);
        return;
      }
      setServerError(err.message.split(/(?<=\.)\s+(?=[A-Z])/).map((sentence, i) => (i === 0 ? `The plan was not saved. ${sentence}` : sentence)));
      setFailedSaves((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  const assign = (courseId, termId) => {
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
              disabled={options.length === 0 || readOnly}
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
      path={['ADVISOR', 'ADVISING_STUDENTS', student.fullName || 'GRADUATION']}
      backTo="/advisor/students"
      onBack={unsaved.guard}
      help={
        readOnly
          ? 'This plan is submitted. It stays read-only while it waits for the Coordinator’s decision.'
          : 'Pick a term for every remaining course, save, then submit the plan to the Coordinator.'
      }
    >
      <PageHead
        title={student.fullName || 'Graduation'}
        chip={
          load.status === 'ready' ? (
            <span className={readOnly ? 'chip blue' : 'chip plain'}>{readOnly ? 'Plan submitted' : draft ? 'Plan draft' : 'New plan'}</span>
          ) : null
        }
        subtitle={student.fullName ? [student.studentId, student.major].filter(Boolean).join(' · ') : 'Assign every remaining course to an upcoming term.'}
      />
      <RecordTabs studentId={studentId} current="graduation" isAdvising student={student.fullName ? student : null} failedStatus={load.code} />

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

          {submittedPlan && (
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="row wrap u-gap-12">
                <span className="stamp blue">Submitted</span>
                <span>
                  Submitted to the Coordinator{submittedPlan.submittedAt ? ` on ${formatDateTime(submittedPlan.submittedAt)}` : ''}. The plan is read-only while
                  it waits for their decision.
                </span>
              </div>
            </div>
          )}

          {lockedByExisting && (
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Already submitted</b>
                <span>
                  {lockedByExisting.replace(/\.$/, '')}. A submitted plan is read-only while it waits for the Coordinator’s decision, so nothing here can be
                  changed or deleted.
                </span>
              </div>
            </div>
          )}

          {draft && !readOnly && (
            <div className="alert ok" role="status">
              <i className="ic ic-check lg" aria-hidden="true" />
              <div className="row wrap u-gap-12">
                <span className="stamp green">Draft</span>
                <span>
                  {!isClean
                    ? 'You have changes that are not saved yet. Save to keep them in the draft.'
                    : complete
                      ? 'This draft is saved and complete. Only you can see it: the Coordinator, the student and other advisors cannot until you submit it.'
                      : 'This draft is saved but unfinished. Only you can see it: the Coordinator, the student and other advisors cannot until you submit it. Come back to finish it any time.'}
                </span>
              </div>
            </div>
          )}

          {draft && !readOnly && draft.respondedAt && draft.responseNote && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Sent back by the Coordinator</b>
                <span>Rejected on {formatDateTime(draft.respondedAt)}. Correct the plan and submit it again. Their note:</span>
                <span className="u-ws-pre-wrap u-ow-anywhere">{draft.responseNote}</span>
              </div>
            </div>
          )}

          {load.dropped > 0 && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                {load.dropped === 1 ? 'One course' : `${load.dropped} courses`} in the saved draft no longer fit: the course is no longer remaining or its term
                is no longer one of the next terms. Choose a term for {load.dropped === 1 ? 'it' : 'them'} again.
              </div>
            </div>
          )}

          <div className="facts n4">
            <span>
              <span className="k">Remaining courses</span>
              <b className="v big">{remaining.length}</b>
              <small className="sm">{remainingHours} credit hours</small>
            </span>
            <span>
              <span className="k">Assigned</span>
              <b className="v big">
                {assignedCount}/{toPlaceCount}
              </b>
              <small className="sm">{assignedCount === toPlaceCount ? 'Every course has a term' : 'Courses still to place'}</small>
            </span>
            <span>
              <span className="k">Allowance</span>
              <b className="v big">{Number.isFinite(limit) ? limit : '—'}</b>
              <small className="sm">{load.summary?.allowance?.rule || 'Credit hours per term'}</small>
            </span>
            <span>
              <span className="k">Plan terms</span>
              <b className="v big">{terms.length}</b>
              <small className="sm">{terms.length ? terms.map(termName).join(', ') : 'None created yet'}</small>
            </span>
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
                    <div className="win-b col u-gap-10">
                      <div className="row u-gap-8">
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
                        <div className="row wrap u-gap-6">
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
              <p className="u-m-0">
                The approved exit exam replaces <b>{remaining.find((c) => c.id === exitExamCourseId)?.code}</b>, so that course needs no term.
              </p>
            ) : (
              <p className="mut u-m-0">
                No approved exit exam for this student. With one, it would replace the single failed course it covers, and that course would need no term.
              </p>
            )}
          </Window>

          <div className="win">
            <div className="win-b row wrap gp-actions">
              <Link className="btn" to={`/advisor/students/${studentId}`} onClick={unsaved.guardLink(() => navigate(`/advisor/students/${studentId}`))}>
                Cancel
              </Link>
              {draft && !readOnly && (
                <button
                  type="button"
                  className="btn out-dan"
                  onClick={() => {
                    setDeleteError('');
                    setConfirmDelete(true);
                  }}
                  disabled={saving}
                >
                  <i className="ic ic-x" aria-hidden="true" />
                  Delete draft
                </button>
              )}
              <span className="sp" />
              {readOnly ? (
                <span className="help">Submitted plans are read-only until the Coordinator decides.</span>
              ) : (
                <>
                  {blockedReason && <span className="help">{blockedReason}</span>}
                  <button type="button" className="btn" onClick={save} disabled={saving || Boolean(blockedReason) || Boolean(draft && isClean)}>
                    <i className="ic ic-disk" aria-hidden="true" />
                    {saving ? 'Saving…' : draft ? (isClean ? 'Saved' : 'Save changes') : 'Save draft'}
                  </button>
                </>
              )}
            </div>
            {!readOnly && !blockedReason && (
              <div className="win-f gp-submit">
                <span className="help">
                  {submitBlockedReason || 'The plan is saved and complete. Submitting sends it to the Coordinator.'}
                  {draft && isClean && Object.keys(errors).length === 0 && toFinish.length > 0 && (
                    <>
                      {' '}
                      Also to finish:
                      <ul className="u-m-4px-0-0 u-pl-20">
                        {toFinish.map((text) => (
                          <li key={text}>{text}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </span>
                <span className="sp" />
                <button
                  type="button"
                  className="btn pri"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setSubmitError('');
                    setConfirmSubmit(true);
                  }}
                  disabled={Boolean(submitBlockedReason) || saving}
                >
                  <i className="ic ic-up" aria-hidden="true" />
                  Submit to Coordinator…
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {unsaved.dialog}

      {confirmSubmit && (
        <Modal title="Submit graduation plan" icon="up" onClose={() => !submitting && setConfirmSubmit(false)} busy={submitting}>
          <p className="u-m-0">
            Submit the graduation plan for <b>{student.fullName || 'this student'}</b> to the Coordinator?
          </p>
          <ul className="u-m-0 u-pl-22">
            <li>The Coordinator is notified and decides whether to accept it.</li>
            <li>The plan becomes read-only: you cannot change or delete it while it waits for that decision.</li>
          </ul>
          {submitError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                <b className="px">Not submitted</b>
                <br />
                {submitError}
              </div>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirmSubmit(false)} disabled={submitting} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={submitPlan} disabled={submitting}>
              <i className="ic ic-up" aria-hidden="true" />
              {submitting ? 'Submitting…' : 'Submit'}
            </button>
          </div>
        </Modal>
      )}

      {confirmDelete && draft && (
        <Modal title="Delete draft graduation plan" icon="warn" onClose={() => !deleting && setConfirmDelete(false)} busy={deleting}>
          <p className="u-m-0">
            Delete your draft graduation plan for <b>{student.fullName || 'this student'}</b>?
          </p>
          <ul className="u-m-0 u-pl-22">
            <li>The saved terms for every course are removed. This cannot be undone.</li>
            <li>Drafts are private to you, so nobody else loses anything. You can start a new plan straight away.</li>
          </ul>
          {deleteError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                <b className="px">Not deleted</b>
                <br />
                {deleteError}
              </div>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)} disabled={deleting} data-autofocus>
              Keep it
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={deletePlan} disabled={deleting}>
              <i className="ic ic-x" aria-hidden="true" />
              {deleting ? 'Deleting…' : 'Delete draft'}
            </button>
          </div>
        </Modal>
      )}

      {load.status === 'ready' && (
        <RecordSection title="Exit exam" id="exit-exam">
          <ExitExamPage />
        </RecordSection>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
