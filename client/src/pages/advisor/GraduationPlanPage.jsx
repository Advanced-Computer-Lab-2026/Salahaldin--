import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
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
import Fold from '../../components/paper/Fold.jsx';
import FolderTree from '../../components/paper/FolderTree.jsx';
import Slip from '../../components/paper/Slip.jsx';
import Stamp from '../../components/paper/Stamp.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import './GraduationPlanPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const PREREQ_CHIP = { passed: 'green', taking: 'blue', missing: 'amber' };
const PREREQ_WORD = { passed: 'passed', taking: 'taking now', missing: 'still to take' };

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col gp-g8">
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
  const { user } = useAuth();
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
  const [started, setStarted] = useState(false);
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
      studentsApi.detail(studentId, { signal }).catch((err) => (err.name === 'AbortError' ? Promise.reject(err) : null)),
      academicTermsApi.list({ signal }),
      exitExamsApi.eligibility(studentId, { signal }),
      graduationPlansApi.draftFor(studentId, { signal })
    ])
      .then(([history, summary, profile, terms, exitExam, savedDraft]) => {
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
          profile,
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
          error: notAdvising ? 'Graduation plans are for advising students. This student is a normal student, so there is nothing to plan.' : cleanMessage(err.message)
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

  const first = (student.fullName || '').split(' ')[0] || 'the student';
  const myId = user?.id ?? user?._id;
  const assigned = load.profile?.assignedAdvisor || null;
  const advisorName = assigned?.fullName || '';
  const notMine = Boolean(assigned?.id && myId && assigned.id !== myId);
  const returned = Boolean(draft && !readOnly && draft.responseNote && (draft.returnedByCoordinator || draft.respondedAt));
  const showTree = Boolean(draft) || started || readOnly;
  const startWhy = notMine ? `Only ${first}'s assigned advisor can start a plan.` : blockedReason;
  const plannedHours = remaining.filter((c) => c.id === exitExamCourseId || assignments[c.id]).reduce((sum, c) => sum + (c.hours || 0), 0);
  const offeredText = (c) => (c.seasons.length ? `offered in ${c.seasons.join(', ')}` : 'any season');
  const toFile = (c) => ({ id: c.id, code: c.code, name: c.name, hours: c.hours ?? 0, offered: offeredText(c) });
  const folders = [
    ...terms.map((t) => ({
      key: t._id,
      name: termName(t),
      kind: 'term',
      limit: Number.isFinite(limit) ? limit : null,
      courses: remaining.filter((c) => c.id !== exitExamCourseId && assignments[c.id] === t._id).map(toFile)
    })),
    { key: 'missing', name: 'Not placed', kind: 'missing', courses: remaining.filter((c) => c.id !== exitExamCourseId && !assignments[c.id]).map(toFile) },
    ...(exitExamCourseId
      ? [{ key: 'exit', name: 'Exit exam', kind: 'exit', meta: 'approved', courses: remaining.filter((c) => c.id === exitExamCourseId).map(toFile) }]
      : [])
  ];
  const overTerms = terms.filter((t) => Number.isFinite(limit) && (totals[t._id] || 0) > limit);
  const errorCount = Object.keys(errors).length;
  const checks = [
    unplacedCount > 0
      ? { kind: 'n', text: `${plural(unplacedCount, 'course still needs', 'courses still need')} a term` }
      : { kind: 'y', text: 'Every remaining course has a term' },
    overTerms.length > 0
      ? { kind: 'n', text: `${overTerms.map(termName).join(', ')} ${overTerms.length === 1 ? 'is' : 'are'} over the ${limit} h allowance` }
      : { kind: 'y', text: Number.isFinite(limit) ? `No term is over the ${limit} h allowance` : 'No term is over the allowance' },
    errorCount > 0
      ? { kind: 'n', text: `${plural(errorCount, 'problem', 'problems')} to fix under Remaining courses` }
      : { kind: 'y', text: 'Every placed course fits its term and its prerequisites' },
    ...toFinish.map((text) => ({ kind: 'n', text })),
    draft && isClean ? { kind: 'y', text: 'The plan is saved' } : { kind: 'd', text: 'Save the plan before you submit it' }
  ];
  const usedTerms = terms.filter((t) => (totals[t._id] || 0) > 0).length;
  const planSummary = !showTree
    ? 'No plan yet'
    : [plural(usedTerms, 'term planned', 'terms planned'), unplacedCount > 0 ? `${plural(unplacedCount, 'course', 'courses')} not placed` : 'every course placed'].join(' · ');
  const planChip = readOnly
    ? { cls: 'chip amber', text: 'Submitted' }
    : returned
      ? { cls: 'chip red', text: 'Returned' }
      : draft
        ? { cls: 'chip blue', text: 'Private draft' }
        : { cls: 'chip', text: showTree ? 'Not saved yet' : 'No plan' };

  const submitPlan = async () => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await graduationPlansApi.submit(draft._id);
      setSubmittedPlan(result || { ...draft, status: 'Submitted', submittedAt: new Date().toISOString() });
      setConfirmSubmit(false);
      setToast(`The graduation plan for ${student.fullName || 'this student'} was submitted to a coordinator.`);
    } catch (err) {
      if (err.status === 409) {
        setConfirmSubmit(false);
        setLockedByExisting(cleanMessage(err.message));
        return;
      }
      setSubmitError(cleanMessage(err.message));
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = () => {
    setDraft(null);
    setStarted(false);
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
        setLockedByExisting(cleanMessage(err.message));
      } else if (err.status === 404) {
        setConfirmDelete(false);
        startOver();
        setToast('This draft had already been deleted. You can start a new plan.');
      } else {
        setDeleteError(cleanMessage(err.message));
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
        setLockedByExisting(cleanMessage(err.message));
        return;
      }
      setServerError(cleanMessage(err.message).split(/(?<=\.)\s+(?=[A-Z])/).map((sentence, i) => (i === 0 ? `The plan was not saved. ${sentence}` : sentence)));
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
        subtitle={student.fullName ? [student.studentId, student.major].filter(Boolean).join(' · ') : undefined}
      />
      <RecordTabs studentId={studentId} current="graduation" isAdvising student={student.fullName ? student : null} failedStatus={load.code}>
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

            {load.dropped > 0 && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div>
                  {load.dropped === 1 ? 'One course' : `${load.dropped} courses`} in the saved draft no longer fit: the course is no longer remaining or its
                  term is no longer one of the next terms. Choose a term for {load.dropped === 1 ? 'it' : 'them'} again.
                </div>
              </div>
            )}

            <Fold id="graduation.plan" level="h2" title="Graduation plan" summary={planSummary} right={<span className={planChip.cls}>{planChip.text}</span>}>
              <div className="col gp-body">
                {notMine && (
                  <ReasonBox>
                    Only {first}'s assigned advisor
                    {advisorName ? `, ${advisorName},` : ''} can make or change {first}'s graduation plan.
                  </ReasonBox>
                )}

                {terms.length === 0 && (
                  <ReasonBox>There is no upcoming Winter, Spring or Summer term yet. An administrator creates them under Academic terms.</ReasonBox>
                )}

                {lockedByExisting && (
                  <ReasonBox>
                    {lockedByExisting.replace(/\.$/, '')}. A submitted plan is read-only while it waits for a coordinator, so nothing here can be changed or
                    deleted.
                  </ReasonBox>
                )}

                {submittedPlan && (
                  <div className="row wrap gp-meta">
                    <Stamp status="Submitted" />
                    <span>
                      Submitted to a coordinator
                      {submittedPlan.submittedAt ? ` on ${formatDateTime(submittedPlan.submittedAt)}` : ''}. It stays read-only until a coordinator decides.
                    </span>
                  </div>
                )}

                {returned && (
                  <Slip tone="rep" head={`Returned by the coordinator${draft.respondedAt ? ` · ${formatDateTime(draft.respondedAt)}` : ''}`}>
                    {draft.responseNote}
                  </Slip>
                )}

                {!showTree && (
                  <div className="emp3 gp-none">
                    <span>
                      {first} has no graduation plan yet.
                      {remaining.length > 0 && terms.length > 0
                        ? ` Place each of ${first}'s ${plural(toPlaceCount, 'remaining course', 'remaining courses')} in ${terms.map(termName).join(', ')}.`
                        : ` ${blockedReason}`}
                    </span>
                    <span className="sp" />
                    <button
                      type="button"
                      className="btn pri"
                      onClick={() => setStarted(true)}
                      disabled={Boolean(startWhy)}
                      aria-describedby={startWhy ? 'gp-start-why' : undefined}
                    >
                      New graduation plan
                    </button>
                  </div>
                )}
                {!showTree && startWhy && <ReasonBox id="gp-start-why">{startWhy}</ReasonBox>}

                {showTree && (
                  <>
                    <span className="gp-meta">
                      {readOnly ? 'Submitted plan · read-only' : 'Private draft · only you can see it'}
                      {!readOnly && draft ? (isClean ? ' · saved' : ' · changes not saved yet') : ''}
                    </span>
                    <FolderTree
                      path={`C:\\${(first || 'STUDENT').toUpperCase()}\\GRADUATION PLAN`}
                      label={`${first}'s graduation plan`}
                      folders={folders}
                      editable={!readOnly && !notMine}
                      onMove={(course, key) => assign(course.id, key === 'missing' ? '' : key)}
                      totalText={`${plannedHours} of ${remainingHours} hours placed`}
                    />
                    {!readOnly && <WhatHappens title="Checks before you submit" items={checks} />}
                  </>
                )}
              </div>
            </Fold>

            {showTree && (
              <Fold
                id="graduation.courses"
                level="h2"
                title={remaining.length > 0 ? `Remaining courses · ${remaining.length}` : 'Remaining courses'}
                summary={`${assignedCount} of ${toPlaceCount} placed · ${remainingHours} h`}
              >
                <DataTable
                  label="Remaining courses"
                  className="gp-table"
                  columns={columns}
                  rows={remaining}
                  getRowKey={(c) => c.id}
                  emptyTitle="Nothing left"
                  emptyMessage={`${first} has no remaining courses, so there is nothing to plan.`}
                />
                <p className="help gp-exit">
                  {approvedExitExam
                    ? `The approved exit exam replaces ${remaining.find((c) => c.id === exitExamCourseId)?.code}, so that course needs no term.`
                    : 'With an approved exit exam, the single failed course it covers needs no term.'}
                </p>
              </Fold>
            )}

            {showTree && !readOnly && !notMine && (
              <div className="row wrap gp-foot">
                {draft && (
                  <button
                    type="button"
                    className="btn out-dan"
                    aria-haspopup="dialog"
                    onClick={() => {
                      setDeleteError('');
                      setConfirmDelete(true);
                    }}
                    disabled={saving}
                  >
                    Delete plan…
                  </button>
                )}
                <span className="sp" />
                <span className="mut" aria-live="polite">
                  {draft ? (isClean ? 'Saved' : 'Not saved yet') : 'Not saved yet'}
                </span>
                <button type="button" className="btn" onClick={save} disabled={saving || Boolean(blockedReason) || Boolean(draft && isClean)}>
                  {saving ? 'Saving…' : 'Save plan'}
                </button>
                <button
                  type="button"
                  className="btn pri"
                  aria-haspopup="dialog"
                  aria-describedby={submitBlockedReason ? 'gp-submit-why' : undefined}
                  onClick={() => {
                    setSubmitError('');
                    setConfirmSubmit(true);
                  }}
                  disabled={Boolean(submitBlockedReason) || saving}
                >
                  Submit to coordinator…
                </button>
              </div>
            )}
            {showTree && !readOnly && !notMine && submitBlockedReason && (
              <div className="gp-why">
                <ReasonBox id="gp-submit-why">{submitBlockedReason}</ReasonBox>
              </div>
            )}
          </div>
        )}

        {unsaved.dialog}

        {confirmSubmit && (
          <Modal title={`Submit ${first}'s graduation plan?`} icon="up" onClose={() => !submitting && setConfirmSubmit(false)} busy={submitting}>
            <WhatHappens
              items={[
                { kind: 'd', text: 'The plan is read-only until a coordinator decides' },
                { kind: 'y', text: 'The coordinators get an alert' },
                { kind: 'y', text: `If it is accepted, ${first} can see it` },
                { kind: 'n', text: "If it is rejected, it comes back to you as a private draft with the coordinator's note" }
              ]}
              footnote="You can't take it back once it is sent. Every check runs again on the server first."
            />
            {submitError && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col gp-g6">
                  <b className="px">Not submitted</b>
                  <span>{submitError}</span>
                </div>
              </div>
            )}
            <div className="row gp-g12">
              <button type="button" className="btn" onClick={() => setConfirmSubmit(false)} disabled={submitting} data-autofocus>
                Go back
              </button>
              <span className="sp" />
              <button type="button" className="btn pri" onClick={submitPlan} disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit plan'}
              </button>
            </div>
          </Modal>
        )}

        {confirmDelete && draft && (
          <Modal title="Delete this graduation plan?" icon="warn" onClose={() => !deleting && setConfirmDelete(false)} busy={deleting}>
            <WhatHappens
              items={[
                { kind: 'n', text: `The private draft for ${first} is deleted, with every term you picked` },
                { kind: 'y', text: `${first}'s schedule and records are not touched` }
              ]}
              footnote="This can't be undone."
            />
            {deleteError && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col gp-g6">
                  <b className="px">Not deleted</b>
                  <span>{deleteError}</span>
                </div>
              </div>
            )}
            <div className="row gp-g12">
              <button type="button" className="btn" onClick={() => setConfirmDelete(false)} disabled={deleting} data-autofocus>
                Keep it
              </button>
              <span className="sp" />
              <button type="button" className="btn dan" onClick={deletePlan} disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete plan'}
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
      </RecordTabs>
    </Shell>
  );
}
