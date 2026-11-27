import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { formatDateTime } from '../../utils/formatDate.js';
import RecordTabs, { RecordSection } from '../../components/RecordTabs.jsx';
import { useRecordHead } from '../../components/RecordHead.jsx';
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
import NextBox from '../../components/paper/NextBox.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import EmptyState from '../../components/ui/EmptyState.jsx';
import './GraduationPlanPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const MIN_PLAN_SEMESTER = 9;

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

// The Graduation tab shows where the plan stands; `edit` (…/graduation/edit) is the page with the steps.
export default function GraduationPlanPage({ edit = false }) {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const viewPath = `/advisor/students/${studentId}/graduation`;
  const editPath = `${viewPath}/edit`;
  const { user } = useAuth();
  const recordHead = useRecordHead(studentId);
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
  const [gpStep, setGpStep] = useState(1);
  const [exitPick, setExitPick] = useState('');
  const stepTop = useRef(null);
  const location = useLocation();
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
      graduationPlansApi.draftFor(studentId, { signal }),
      // The student's Submitted or Accepted plan, so reopening the page shows it read-only (not "no plan").
      graduationPlansApi
        .status(studentId, { signal })
        .then((status) =>
          status?.current
            ? graduationPlansApi
                .detail(status.current._id, { signal })
                .catch((err) => (err.name === 'AbortError' ? Promise.reject(err) : null))
                .then((detail) => ({ ...status.current, ...(detail || {}) }))
            : null
        )
        .catch((err) => (err.name === 'AbortError' ? Promise.reject(err) : null))
    ])
      .then(([history, summary, profile, terms, exitExam, savedDraft, livePlan]) => {
        const normalized = normalizeHistory(history);
        const planTerms = Array.isArray(terms) ? terms : [];
        const termIds = new Set(nextTerms(planTerms).map((t) => String(t._id)));
        const courseIds = new Set(normalized.remaining.filter((c) => c.type !== 'Elective').map((c) => c.id));
        const kept = {};
        let dropped = 0;
        if (livePlan) {
          // A submitted or accepted plan wins over any draft: show what was submitted, read-only.
          (livePlan.byTerm || []).forEach((t) => (t.courses || []).forEach((c) => (kept[String(c.id)] = String(t.academicTerm.id))));
        } else {
          (savedDraft?.courseAssignments || []).forEach((a) => {
            if (courseIds.has(String(a.course)) && termIds.has(String(a.academicTerm))) kept[String(a.course)] = String(a.academicTerm);
            else dropped += 1;
          });
        }
        setSubmittedPlan(livePlan || null);
        setLockedByExisting('');
        setDraft(livePlan ? null : savedDraft || null);
        setAssignments(kept);
        setSavedAssignments(kept);
        setLoad({
          status: 'ready',
          history: normalized,
          summary,
          profile,
          terms: planTerms,
          exitExams: Array.isArray(exitExam?.requests) ? exitExam.requests : [],
          exitEligible: Boolean(exitExam?.eligible),
          exitCourseId: exitExam?.eligible ? exitExam.failedCourses?.[0]?.id || null : null,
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
          error: notAdvising
            ? 'Graduation plans are for advising students. This student is a normal student, so there is nothing to plan.'
            : cleanMessage(err.message)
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
  const pendingExitCourseId = load.exitExams.find((r) => r.status === 'Pending')?.course?.id || null;
  // The course that can use an exit exam: the eligible one, or the one whose request is waiting (the server then says
  // "not eligible" only because a second request can't be sent, so the Exit exam folder must stay).
  const exitCourseId = load.exitCourseId || (remaining.some((c) => c.id === pendingExitCourseId) ? pendingExitCourseId : null);
  useEffect(() => {
    if (pendingExitCourseId && remaining.some((c) => c.id === pendingExitCourseId)) setExitPick(pendingExitCourseId);
  }, [pendingExitCourseId, remaining]);
  const pickedExit = !exitExamCourseId && exitPick && remaining.some((c) => c.id === exitPick) ? exitPick : '';
  const exitStepCourseId = exitExamCourseId || pickedExit || null;
  const exitStepCode = remaining.find((c) => c.id === exitStepCourseId)?.code || '';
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
  if (pickedExit && allErrors[courseField(pickedExit)]) {
    allErrors[courseField(pickedExit)] = `${exitStepCode} waits for an approved exit exam (step 3), or move it to a term.`;
  }
  const complete = Object.keys(allErrors).length === 0;
  const unplacedCount = toPlaceCount - remaining.filter((c) => c.id !== exitExamCourseId && (assignments[c.id] || c.id === pickedExit)).length;
  const toFinish = Object.entries(allErrors)
    .filter(([id]) => !errors[id] && !(id.startsWith('gp-course-') && !assignments[id.slice('gp-course-'.length)]))
    .map(([, text]) => text);

  const semesterNow = load.profile?.currentSemester ?? student.currentSemester;
  const tooEarly = Number.isInteger(semesterNow) && semesterNow < MIN_PLAN_SEMESTER;
  const blockedReason = tooEarly
    ? `Graduation plans are for students in semester ${MIN_PLAN_SEMESTER} or later. ${(student.fullName || 'The student').split(' ')[0]} is in semester ${semesterNow}.`
    : remaining.length === 0
      ? 'This student has no remaining courses, so there is nothing to plan.'
      : terms.length === 0
        ? 'There are no upcoming terms to plan into yet.'
        : '';

  const readOnly = Boolean(submittedPlan) || Boolean(lockedByExisting);
  const unplaced = remaining.filter((c) => c.id !== exitExamCourseId && c.id !== pickedExit && !assignments[c.id]).map((c) => c.code);
  const unplacedCodes =
    unplaced.length > 3 ? `${unplaced.slice(0, 3).join(', ')} and ${unplaced.length - 3} more` : unplaced.join(', ').replace(/, ([^,]*)$/, ' and $1');
  const submitBlockedReason = tooEarly
    ? blockedReason
    : !draft
      ? 'Save the plan as a draft first.'
      : !isClean
        ? 'Save your changes first: only the saved plan is submitted.'
        : Object.keys(errors).length > 0
          ? 'Fix the problems above first.'
          : !complete
            ? unplaced.length > 0
              ? `Place ${unplacedCodes} in a term before you submit.`
              : pickedExit
                ? load.exitExams.some((r) => r.status === 'Pending' && r.course?.id === pickedExit)
                  ? `${exitStepCode}'s exit exam is waiting for a coordinator. You can submit the plan once it is approved.`
                  : `Request ${exitStepCode}'s exit exam above. You can submit the plan once it is approved.`
                : toFinish[0] || 'The plan is not complete yet. Only a complete plan can be submitted.'
            : '';

  const first = (student.fullName || '').split(' ')[0] || 'the student';
  const myId = user?.id ?? user?._id;
  const assigned = load.profile?.assignedAdvisor || null;
  const advisorName = assigned?.fullName || '';
  const notMine = Boolean(assigned?.id && myId && assigned.id !== myId);
  const returned = Boolean(draft && !readOnly && draft.responseNote && (draft.returnedByCoordinator || draft.respondedAt));
  const showTree = (edit && !notMine && !tooEarly) || readOnly;
  const draftView = Boolean(draft) && !showTree;
  // Outside the edit page, a saved draft or a submitted plan shows as an overview: the plan and its checks, folded.
  const overview = !edit && (draftView || readOnly);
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
    {
      key: 'missing',
      name: 'Not placed yet',
      kind: 'missing',
      courses: remaining.filter((c) => c.id !== exitExamCourseId && c.id !== pickedExit && !assignments[c.id]).map(toFile)
    },
    ...(exitExamCourseId
      ? [{ key: 'exit', name: 'Exit exam', kind: 'exit', meta: 'approved', courses: remaining.filter((c) => c.id === exitExamCourseId).map(toFile) }]
      : exitCourseId
        ? [
            {
              key: 'exit',
              name: 'Exit exam',
              kind: 'exit',
              meta: pickedExit && pickedExit === pendingExitCourseId ? 'waiting for a coordinator · step 3' : 'needs an approved exit exam · step 3',
              target: true,
              movable: true,
              courses: remaining.filter((c) => c.id === pickedExit).map(toFile)
            }
          ]
        : [])
  ];
  const savedText = draft && !readOnly && draft.updatedAt ? `Saved ${formatDateTime(draft.updatedAt)}` : '';
  const usedTerms = terms.filter((t) => (totals[t._id] || 0) > 0).length;
  const planSummary = !showTree && !draft
    ? 'No plan yet'
    : [
        plural(usedTerms, 'term planned', 'terms planned'),
        unplacedCount > 0 ? `${plural(unplacedCount, 'course', 'courses')} not placed` : 'every course placed'
      ].join(' · ');
  const accepted = submittedPlan?.status === 'Accepted';
  const planChip = readOnly
    ? accepted
      ? { cls: 'chip green', text: 'Accepted' }
      : { cls: 'chip amber', text: 'Submitted' }
    : returned
      ? { cls: 'chip red', text: 'Returned' }
      : draft
        ? { cls: 'chip blue', text: 'Private draft' }
        : { cls: 'chip', text: showTree ? 'Not saved yet' : 'No plan' };

  const errorTexts = Object.values(allErrors);
  const firstOf = (re) => errorTexts.find((t) => re.test(t)) || '';
  const seasonProblem = firstOf(/only offered in/);
  const preProblem = firstOf(/must be taken before|prerequisite|needs /);
  const limitProblem = terms.map((t) => allErrors[termField(t._id)]).find(Boolean) || '';
  const exitCode = remaining.find((c) => c.id === exitExamCourseId)?.code;
  const checks = [
    unplacedCount > 0
      ? { k: 'n', t: `${unplacedCodes} ${unplaced.length === 1 ? 'is' : 'are'} not placed in a term yet` }
      : pickedExit
        ? { k: 'n', t: `${exitStepCode} waits for an approved exit exam (step 3)` }
        : { k: 'y', t: exitCode ? `Every remaining course is placed (${exitCode} by its approved exit exam)` : 'Every remaining course is placed' },
    seasonProblem ? { k: 'n', t: seasonProblem } : { k: 'y', t: 'Each course is in a season it is offered in' },
    preProblem ? { k: 'n', t: preProblem } : { k: 'y', t: 'Prerequisites come before the courses that need them' },
    limitProblem
      ? { k: 'n', t: limitProblem }
      : Number.isFinite(limit)
        ? { k: 'y', t: `Every term is within the ${limit}-hour limit` }
        : { k: 'd', t: 'No credit-hour limit is known for these terms' }
  ];
  const pendingExit = load.exitExams.some((r) => r.status === 'Pending');
  const oneLeft = unplaced.length === 1 ? unplaced[0] : '';
  const wantsExitExam = location.hash === '#exit-exam';

  // The exit-exam requests decide whether the plan can be submitted: read them again after one is sent, and each
  // time step 3 opens (a coordinator may have decided in the meantime), without touching the unsaved plan.
  const refreshExitExams = useCallback(() => {
    exitExamsApi
      .eligibility(studentId)
      .then((exitExam) =>
        setLoad((prev) => ({
          ...prev,
          exitExams: Array.isArray(exitExam?.requests) ? exitExam.requests : [],
          exitEligible: Boolean(exitExam?.eligible),
          exitCourseId: exitExam?.eligible ? exitExam.failedCourses?.[0]?.id || null : null
        }))
      )
      .catch(() => {});
  }, [studentId]);
  useEffect(() => {
    if (gpStep === 3 && load.status === 'ready') refreshExitExams();
  }, [gpStep]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wantsExitExam || load.status !== 'ready' || tooEarly) return;
    if (!edit) {
      navigate(`${editPath}#exit-exam`, { replace: true });
      return;
    }
    setGpStep(3);
    requestAnimationFrame(() => document.getElementById('exit-exam')?.scrollIntoView({ block: 'start' }));
  }, [wantsExitExam, load.status, tooEarly, edit]); // eslint-disable-line react-hooks/exhaustive-deps

  // The steps are only for the student's assigned advisor, and only from semester 9: anyone else goes back to the tab.
  useEffect(() => {
    if (edit && load.status === 'ready' && (notMine || tooEarly)) navigate(viewPath, { replace: true });
  }, [edit, load.status, notMine, tooEarly]); // eslint-disable-line react-hooks/exhaustive-deps

  const nextStep = notMine
    ? { warn: true, text: `Only ${first}'s assigned advisor${advisorName ? `, ${advisorName},` : ''} can make ${first}'s plan or request an exit exam.` }
    : accepted
      ? { turn: false, text: `A coordinator accepted the plan. ${first} can see it.` }
      : readOnly
      ? { turn: false, text: "Waiting for a coordinator's decision. The plan is read-only." }
      : blockedReason && !showTree && !draft
        ? { warn: true, text: blockedReason }
        : !showTree && !draft
          ? { text: `make ${first}'s graduation plan.` }
          : returned
            ? { text: "fix the plan with the coordinator's note and submit it again." }
            : unplacedCount > 0
              ? {
                  text: pendingExit
                    ? `wait for the exit-exam decision, or place ${unplacedCodes} in a term.`
                    : oneLeft && oneLeft === remaining.find((c) => c.id === exitCourseId)?.code && !exitExamCourseId
                      ? `place ${oneLeft}, or move it to Exit exam.`
                      : `place ${unplacedCodes} in a term.`
                }
              : pickedExit
                ? { text: pendingExit ? `wait for the coordinator to decide on ${exitStepCode}'s exit exam.` : `request ${exitStepCode}'s exit exam (step 3).` }
                : !complete || Object.keys(errors).length > 0
                  ? { text: 'fix the checks that failed, then submit the plan.' }
                  : !draft || !isClean
                    ? { text: 'save the plan, then submit it to a coordinator.' }
                    : { text: 'submit the plan to a coordinator.' };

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
      goStep(1);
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
      setServerError(
        cleanMessage(err.message)
          .split(/(?<=\.)\s+(?=[A-Z])/)
          .map((sentence, i) => (i === 0 ? `The plan was not saved. ${sentence}` : sentence))
      );
      setFailedSaves((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  const GP_STEPS = ['Place the courses', 'Check the plan', 'Exit exam'];
  const goStep = (n) => {
    setGpStep(n);
    const top = stepTop.current;
    if (!top) return;
    const head = document.querySelector('.ph');
    const cover = head && getComputedStyle(head).position === 'sticky' ? head.getBoundingClientRect().height : 0;
    const y = top.getBoundingClientRect().top;
    if (y < cover) window.scrollTo({ top: window.scrollY + y - cover - 12, behavior: 'smooth' });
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

  const wizard = showTree && (
    <div className="col gp-wiz">
      <div ref={stepTop} className="gp-anchor" />
      <div className="gp-ph">
        <span className="gp-of">
          Step {gpStep} of {GP_STEPS.length}
        </span>
        <h3 className="gp-st">
          <span className="gp-n" aria-hidden="true">
            {gpStep}
          </span>
          {GP_STEPS[gpStep - 1]}
        </h3>
        <span className="mut gp-sum">
          {gpStep === 1
            ? `${plannedHours} of ${remainingHours} hours placed · move each course into a term`
            : gpStep === 2
              ? checks.every((c) => c.k !== 'n')
                ? 'every check passes'
                : `${plural(checks.filter((c) => c.k === 'n').length, 'check fails', 'checks fail')}`
              : exitStepCourseId
                ? `for ${exitStepCode}, the course in the Exit exam folder`
                : 'no course is in the Exit exam folder, so no exit exam is needed'}
        </span>
      </div>

      {gpStep === 1 && (
        <FolderTree
          path={`C:\\${(first || 'STUDENT').toUpperCase()}\\GRADUATION PLAN`}
          label={`${first}'s graduation plan`}
          folders={folders}
          editable={!readOnly && !notMine}
          onMove={(course, key) => {
            if (key === 'exit') {
              setExitPick(course.id);
              assign(course.id, '');
              return;
            }
            if (course.id === pickedExit) setExitPick('');
            assign(course.id, key === 'missing' ? '' : key);
          }}
          canMoveTo={(course, folder) => folder.kind !== 'exit' || course.id === exitCourseId}
          totalText={`${plannedHours} of ${remainingHours} hours placed`}
          fieldId={(course) => courseField(course.id)}
          errorOf={(course) => errors[courseField(course.id)]}
        />
      )}

      {gpStep === 2 && (
        <div className="ckl gp-checks" role="list" aria-label="Checks before you submit">
          <div className="ckl-h">Checks before you submit</div>
          {checks.map((c) => (
            <div key={c.t} className="ck2" role="listitem">
              <i className={c.k} aria-hidden="true">
                {c.k === 'y' ? '✓' : c.k === 'n' ? '✕' : '–'}
              </i>
              <span>
                <span className="gp-sr">{c.k === 'y' ? 'Passed: ' : c.k === 'n' ? 'Not passed: ' : 'Not checked: '}</span>
                {c.t}
              </span>
            </div>
          ))}
        </div>
      )}

      {gpStep === 3 && (
        <div id="exit-exam" className="gp-exit">
          <RecordSection title="Exit exam" id="gp-exit-exam" alwaysOpen>
            <ExitExamPage courseId={exitStepCourseId} onSent={refreshExitExams} />
          </RecordSection>
        </div>
      )}

      <div className="row wrap gp-foot">
        <button
          type="button"
          className="btn"
          onClick={() => (gpStep === 1 ? (edit ? unsaved.guard(() => navigate(viewPath)) : undefined) : goStep(gpStep - 1))}
          disabled={gpStep === 1 && !edit}
          aria-label={gpStep > 1 ? `Back to step ${gpStep - 1}, ${GP_STEPS[gpStep - 2]}` : 'Back to the Graduation tab'}
        >
          <i className="ic ic-left" aria-hidden="true" />
          Back
        </button>
        {edit && gpStep === GP_STEPS.length && (
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(viewPath))}>
            Back to Graduation tab
          </button>
        )}
        {draft && !readOnly && !notMine && (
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
        {!readOnly && !notMine && (
          <>
            <span className="mut" aria-live="polite">
              {draft ? (isClean ? 'Saved' : 'Not saved yet') : 'Not saved yet'}
            </span>
            <button type="button" className="btn" onClick={save} disabled={saving || Boolean(blockedReason) || Boolean(draft && isClean)}>
              {saving ? 'Saving…' : 'Save plan'}
            </button>
          </>
        )}
        {gpStep < GP_STEPS.length ? (
          <button
            type="button"
            className="btn pri"
            onClick={() => goStep(gpStep + 1)}
            aria-label={`Next: step ${gpStep + 1}, ${GP_STEPS[gpStep]}`}
          >
            Next
            <i className="ic ic-left gp-flip" aria-hidden="true" />
          </button>
        ) : (
          !readOnly &&
          !notMine && (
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
          )
        )}
      </div>
      {gpStep === GP_STEPS.length && !readOnly && !notMine && submitBlockedReason && (
        <div className="gp-why">
          <ReasonBox id="gp-submit-why">{submitBlockedReason}</ReasonBox>
        </div>
      )}
    </div>
  );

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', student.fullName || 'GRADUATION']}
      backTo={edit ? viewPath : '/advisor/students'}
      onBack={unsaved.guard}
      help={
        readOnly
          ? 'Submitted. It stays read-only until the coordinator decides.'
          : 'Put every remaining course in a term, save, then submit. Until then only you can see it.'
      }
    >
      <PageHead
        title={student.fullName || 'Graduation'}
        chip={recordHead.chip}
        box={
          load.status === 'ready' && !(tooEarly && !showTree && !notMine && !readOnly) ? (
            <NextBox warn={Boolean(nextStep.warn)} turn={nextStep.turn !== false}>
              {nextStep.warn || nextStep.turn === false ? nextStep.text : ` ${nextStep.text}`}
            </NextBox>
          ) : undefined
        }
      />
      {edit ? (
        <div className="col gp-plan gp-edit" {...unsaved.formProps}>
          {load.status === 'error' && <ErrorAlert title="Could not load the plan data" message={load.error} onRetry={() => setReloadKey((k) => k + 1)} />}
          {load.status === 'loading' && (
            <Window title="Graduation plan" icon="grad">
              <p className="px" role="status">
                Loading
                <span className="cur" />
              </p>
            </Window>
          )}
          {load.status === 'ready' && showTree && (
            <>
              <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError].flat()} />
              {load.dropped > 0 && (
                <div className="alert warn" role="status">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <div>
                    {load.dropped === 1 ? 'One course' : `${load.dropped} courses`} in the saved draft no longer fit. Choose a term for{' '}
                    {load.dropped === 1 ? 'it' : 'them'} again.
                  </div>
                </div>
              )}
              {returned && (
                <Slip tone="rep" head={`Returned by the coordinator${draft.respondedAt ? ` · ${formatDateTime(draft.respondedAt)}` : ''}`}>
                  {draft.responseNote}
                </Slip>
              )}
              <Window title={`${first}'s graduation plan${savedText ? ` · ${savedText.toLowerCase()}` : ''}`} icon="grad">
                {wizard}
              </Window>
            </>
          )}
        </div>
      ) : (
      <RecordTabs studentId={studentId} current="graduation" isAdvising student={student.fullName ? student : null} failedStatus={load.code}>
        {load.status === 'error' && <ErrorAlert title="Could not load the plan data" message={load.error} onRetry={() => setReloadKey((k) => k + 1)} />}

        {load.status === 'not-advising' && (
          <Window title="Graduation plan" icon="grad">
            <EmptyState title="Not an advising student">{cleanMessage(load.error)}</EmptyState>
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
            <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError].flat()} />

            {load.dropped > 0 && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div>
                  {load.dropped === 1 ? 'One course' : `${load.dropped} courses`} in the saved draft no longer fit: the course is no longer remaining or its
                  term is no longer one of the next terms. Choose a term for {load.dropped === 1 ? 'it' : 'them'} again.
                </div>
              </div>
            )}

            <Fold
              id="graduation.plan"
              level="h2"
              title={`Graduation plan · ${planChip.text.toLowerCase()}`}
              summary={planSummary}
              right={savedText ? <span className="mut gp-saved">{savedText}</span> : undefined}
            >
              <div className="col gp-body">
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
                    <Stamp status={accepted ? 'Accepted' : 'Submitted'} />
                    {accepted ? (
                      <span>
                        Accepted by a coordinator
                        {submittedPlan.respondedAt ? ` on ${formatDateTime(submittedPlan.respondedAt)}` : ''}. {first} can see it. It is read-only.
                      </span>
                    ) : (
                      <span>
                        Submitted to a coordinator
                        {submittedPlan.submittedAt ? ` on ${formatDateTime(submittedPlan.submittedAt)}` : ''}. It stays read-only until a coordinator decides.
                      </span>
                    )}
                  </div>
                )}

                {returned && (
                  <Slip tone="rep" head={`Returned by the coordinator${draft.respondedAt ? ` · ${formatDateTime(draft.respondedAt)}` : ''}`}>
                    {draft.responseNote}
                  </Slip>
                )}

                {!showTree && tooEarly && (
                  <EmptyState className="gp-none" title="Not available yet">
                    {blockedReason}
                  </EmptyState>
                )}
                {draftView && (
                  <EmptyState
                    className="gp-none"
                    title={returned ? 'Draft returned by the coordinator' : 'Private draft'}
                    action={
                      <button
                        type="button"
                        className="btn pri"
                        onClick={() => navigate(editPath)}
                      >
                        Edit draft
                      </button>
                    }
                  >
                    {returned ? "Fix it with the coordinator's note, then submit it again." : 'Only you can see it until you submit it to a coordinator.'}
                  </EmptyState>
                )}
                {!showTree && !draft && !tooEarly && (
                  <EmptyState
                    className="gp-none"
                    title={`${first} has no graduation plan yet`}
                    action={
                      !startWhy && (
                      <button
                        type="button"
                        className="btn pri"
                        onClick={() => navigate(editPath)}
                      >
                        Create graduation plan
                      </button>
                      )
                    }
                  >
                    {remaining.length > 0 && terms.length > 0
                      ? `Place each of ${first}'s ${plural(toPlaceCount, 'remaining course', 'remaining courses')} in ${terms.map(termName).join(', ')}.`
                      : blockedReason}
                  </EmptyState>
                )}

                {overview && (
                  <div className="col gp-over">
                    <Fold id="graduation.overview.plan" title="The plan" summary={`${plural(usedTerms, 'term', 'terms')} · ${plannedHours} of ${remainingHours} hours placed`}>
                      <FolderTree
                        path={`C:\\${(first || 'STUDENT').toUpperCase()}\\GRADUATION PLAN`}
                        label={`${first}'s graduation plan`}
                        folders={folders.filter((f) => f.courses.length > 0 || f.kind === 'term')}
                        totalText={`${plannedHours} of ${remainingHours} hours placed`}
                        errorOf={(course) => errors[courseField(course.id)]}
                      />
                    </Fold>
                    <Fold
                      id="graduation.overview.checks"
                      title="Checks"
                      summary={checks.every((c) => c.k !== 'n') ? `All ${checks.length} pass` : plural(checks.filter((c) => c.k === 'n').length, 'check fails', 'checks fail')}
                    >
                      <div className="ckl gp-checks" role="list" aria-label="Plan checks">
                        {checks.map((c) => (
                          <div key={c.t} className="ck2" role="listitem">
                            <i className={c.k} aria-hidden="true">
                              {c.k === 'y' ? '✓' : c.k === 'n' ? '✕' : '–'}
                            </i>
                            <span>
                              <span className="gp-sr">{c.k === 'y' ? 'Passed: ' : c.k === 'n' ? 'Not passed: ' : 'Not checked: '}</span>
                              {c.t}
                            </span>
                          </div>
                        ))}
                      </div>
                    </Fold>
                  </div>
                )}

                {!edit && !overview && wizard}
              </div>
            </Fold>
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

        <Toast message={toast} onClose={closeToast} />
      </RecordTabs>
      )}
    </Shell>
  );
}
