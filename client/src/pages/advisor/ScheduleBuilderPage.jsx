import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import Fold from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import WeekPlanner, { ChoicesSummary } from '../../components/paper/WeekPlanner.jsx';
import BuilderHours from './BuilderHours.jsx';
import MandatoryWindow, { useMandatory } from './BuilderMandatory.jsx';
import EligibleWindow from './BuilderEligible.jsx';
import BuilderValidation from './BuilderValidation.jsx';
import BuilderSlotsModal from './BuilderSlotsModal.jsx';
import BachelorProjectWindow from './BachelorProjectWindow.jsx';
import RemovalRequestModal from './RemovalRequestModal.jsx';
import BuilderCourses, { missingSlots, notChosen, useOfferingTypes } from './BuilderCourses.jsx';
import { BeforeProcessing, ProcessModal, ProcessedPanel, ReopenModal, blockerText, useProcessBlockers, useProcessedBy } from './BuilderProcess.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { preferencesApi } from '../../services/preferencesApi.js';
import { EDITABLE, PROCESSABLE, keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDateTime, formatRelative, formatTime } from '../../utils/formatDate.js';
import { dayMonth } from '../../utils/swap.js';
import { daysOffText, groupText, plannerOf, timesText, toForm } from '../../utils/preferences.js';
import { PERIODS } from '../../utils/offerings.js';
import { ScheduleChip } from '../../components/RecordHead.jsx';
import { STAFF } from '../schedule/useStudentSchedule.js';
import './ScheduleBuilderPage.css';

const VIEWERS = {
  advisor: {
    slotRequest: (id) => `/advisor/plans/slot-changes/${encodeURIComponent(id)}`,
    slotList: '/advisor/plans/slot-changes',
    extraRequest: (id) => `/advisor/plans/extra-hours/${encodeURIComponent(id)}`,
    history: null
  },
  coordinator: {
    slotRequest: (id) => `/coordinator/inbox/slot-changes/${encodeURIComponent(id)}`,
    slotList: '/coordinator/inbox/slot-changes',
    extraRequest: (id) => `/coordinator/inbox/extra-hours/${encodeURIComponent(id)}`,
    history: (id) => `/coordinator/people/${id}/records#schedule-history`
  }
};

const REVIEW = ['Ready for Student Review', 'Change Request Pending'];

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const firstName = (student) => student?.fullName?.replace(/^Dr\.?\s+/i, '').split(' ')[0] || 'The student';

function Loading({ text }) {
  return (
    <div className="col sb-state" role="status">
      <p className="px sb-wait">
        {text}
        <span className="cur" />
      </p>
    </div>
  );
}

function Failure({ title, message, onRetry, extra }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col sb-g8">
        <b className="px">{title}</b>
        <span>{message}</span>
        {extra && <span>{extra}</span>}
        {onRetry && (
          <div>
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PreferencesPanel({ prefs, name, termLabel, onRetry, onHide }) {
  const form = prefs.data ? toForm(prefs.data) : null;
  const planner = form ? plannerOf(form) : null;
  const when =
    prefs.status === 'ready'
      ? prefs.data.updatedAt
        ? `Last updated ${formatDateTime(prefs.data.updatedAt)}`
        : 'Submitted'
      : prefs.status === 'none'
        ? 'None submitted'
        : prefs.status === 'loading'
          ? 'Loading…'
          : 'Not loaded';
  return (
    <section id="preferences" className="sbx-panel" aria-label={`${name}'s preferences`}>
      <div className="sbx-hd">
        <b>
          {name}'s preferences
          <span className="sbx-when">{when}</span>
        </b>
        <button type="button" className="tg" aria-expanded="true" onClick={onHide}>
          × Hide
        </button>
      </div>
      <div className="sbx-bdy">
        {prefs.status === 'loading' && <Loading text="Loading the preferences" />}
        {prefs.status === 'error' && <Failure title="Could not load the preferences" message={prefs.error} onRetry={onRetry} />}
        {prefs.status === 'none' && (
          <p className="sbx-m0">
            {name} has not submitted preferences{termLabel ? ` for ${termLabel}` : ''}. The draft can still be built.
          </p>
        )}
        {prefs.status === 'ready' && form && (
          <>
            <WeekPlanner small term={termLabel} days={planner.days} periods={planner.periods} label={`${name}'s week`} />
            <ChoicesSummary
              small
              label={`${name}'s choices`}
              rows={[
                ['Times', timesText(form)],
                ['Groups', form.preferredGroups.length ? form.preferredGroups.map(groupText).join(', then ') : 'No preference'],
                ['Days off', daysOffText(form.desiredDaysOff)],
                ['Note', form.note.trim() || 'No note']
              ]}
            />
          </>
        )}
      </div>
    </section>
  );
}

function toSessions(courses) {
  return courses.flatMap((course) =>
    Object.values(course.parts || {})
      .filter((part) => part.day && part.startTime)
      .map((part) => ({
        key: `${course.id}-${part.type}`,
        type: part.type,
        code: course.code,
        name: course.name,
        room: part.room,
        day: part.day,
        startTime: part.startTime,
        endTime: part.endTime,
        groupNumber: part.groupNumber
      }))
  );
}

export default function ScheduleBuilderPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;
  const staff = STAFF[roleKey] || STAFF.advisor;
  const myId = user?.id ?? user?._id;
  const currentTerm = useCurrentTerm();

  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '', code: null });
  const [profileKey, setProfileKey] = useState(0);
  const [draft, setDraft] = useState({ status: 'loading', data: null, error: '' });
  const [draftKey, setDraftKey] = useState(0);
  const [prefs, setPrefs] = useState({ status: 'loading', data: null, error: '' });
  const [prefsKey, setPrefsKey] = useState(0);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [removeError, setRemoveError] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const navigate = useNavigate();
  const [changeKey, setChangeKey] = useState(0);
  const [hours, setHours] = useState(null);
  const [validation, setValidation] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [readyError, setReadyError] = useState('');
  const [blockKey, setBlockKey] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [processedAt, setProcessedAt] = useState(null);
  const [reopenNote, setReopenNote] = useState(null);
  const [view, setView] = useState(roleKey === 'coordinator' ? 'week' : 'list');
  const [editing, setEditing] = useState(false);
  const [panels, setPanels] = useState({ prefs: false });
  const [stepNo, setStepNo] = useState(1);
  // The advisor's own open draft first shows the timetable so far; Edit draft opens the steps.
  const [building, setBuilding] = useState(false);
  const stepTop = useRef(null);
  const [open, setOpen] = useState('');
  const [slotsFor, setSlotsFor] = useState(null);
  const [sentNow, setSentNow] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    setProfile({ status: 'loading', data: null, error: '', code: null });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setProfile({ status: 'ready', data, error: '', code: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setProfile({ status: 'error', data: null, error: err.message, code: err.status });
      });
    return () => controller.abort();
  }, [studentId, profileKey]);

  useEffect(() => {
    const controller = new AbortController();
    setDraft((current) => (current.status === 'ready' ? current : { status: 'loading', data: null, error: '' }));
    draftSchedulesApi
      .get(studentId, undefined, { signal: controller.signal })
      .then((data) => {
        const next = normalizeDraft(data);
        setDraft({ status: next.status === 'Not Started' ? 'none' : 'ready', data: next, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        if (err.status === 404) setDraft({ status: 'none', data: null, error: '' });
        else setDraft({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, draftKey]);

  const termId = draft.data?.termId || currentTerm?._id || '';
  const termLabel = draft.data?.term ? termName(draft.data.term) : currentTerm ? termName(currentTerm) : '';

  useEffect(() => {
    if (!termId) return undefined;
    const controller = new AbortController();
    setPrefs({ status: 'loading', data: null, error: '' });
    preferencesApi
      .get(studentId, termId, { signal: controller.signal })
      .then((data) => {
        const found = data?.preferences || null;
        setPrefs({ status: found ? 'ready' : 'none', data: found, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        if (err.status === 404) setPrefs({ status: 'none', data: null, error: '' });
        else setPrefs({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, termId, prefsKey]);

  const student = profile.data;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isMine = Boolean(myId) && student?.assignedAdvisor?.id === myId;
  const coordinator = roleKey === 'coordinator';
  const canEdit = isMine || (coordinator && editing);
  const canCreate = isMine || coordinator;
  const data = draft.data;
  const hasDraft = draft.status === 'ready';
  const editable = hasDraft && EDITABLE.includes(data.status);
  const locked = hasDraft && !editable;
  const name = firstName(student);
<<<<<<< HEAD
  const blockedHelp = !canCreate ? `Only ${name}'s assigned advisor can build this draft.` : '';
  const readOnly = coordinator && !editing && editable;
=======
>>>>>>> origin/main
  const canChange = editable && canEdit && !busy;
  const canMark = canChange && validation?.isValid === true;
  const processable = hasDraft && PROCESSABLE.includes(data.status);
  const processed = hasDraft && data.status === 'Processed';
  const inReview = hasDraft && REVIEW.includes(data.status);
  const advisorName = student?.assignedAdvisor?.fullName;
  const notMine = roleKey === 'advisor' && profile.status === 'ready' && !isMine;
  // Only the student's own advisor (or the coordinator) builds the draft; anyone else just sees the schedule so far.
  const viewOnly = hasDraft && (!editable || !canEdit);
  const overview = hasDraft && editable && canEdit && !building;
  const types = useOfferingTypes(studentId, data?.termId, hasDraft ? data.courses : []);
  const mandatory = useMandatory(studentId, data?.termId, changeKey, hasDraft);
  const blockers = useProcessBlockers(studentId, hasDraft && isAdvising, `${blockKey}-${changeKey}`);
  const processedBy = useProcessedBy(studentId, processed, roleKey === 'coordinator', changeKey);
  const blockReason = processable ? blockerText(blockers, name) : '';
  const missing = hasDraft ? missingSlots(data.courses, types) : 0;
  const mandatoryCourses = hasDraft ? data.courses.filter((course) => course.mandatory) : [];
  const otherCourses = hasDraft ? data.courses.filter((course) => !course.mandatory) : [];
  const mandatoryHours = mandatoryCourses.reduce((sum, course) => sum + (course.hours || 0), 0);
  const otherHours = otherCourses.reduce((sum, course) => sum + (course.hours || 0), 0);
  const offeredLeftOut = mandatory.candidates.filter((course) => mandatory.offered.has(course.id) && !mandatoryCourses.some((c) => c.id === course.id));
  const mandatoryDone = mandatory.ready ? offeredLeftOut.length === 0 : null;
  const pendingRemoval = { ...mandatory.pending, ...sentNow };
  const removable = mandatory.candidates.filter((course) => !(course.id in pendingRemoval));
  const canRequestRemoval = roleKey === 'advisor' && isMine && mandatory.ready && removable.length > 0;
  const removalWhy =
    roleKey !== 'advisor'
      ? ''
      : !isMine
        ? `Only ${name}'s assigned advisor can request a removal.`
        : mandatory.ready && mandatory.candidates.length === 0
          ? `${name} has no mandatory course.`
          : mandatory.ready && removable.length === 0
            ? 'Every mandatory course already has a pending request.'
            : '';
  const reasonOf = (course) => {
    const found = mandatory.candidates.find((c) => c.id === course.id);
    return found ? found.reasons.map((reason) => reason.text.toLowerCase()).join(', ') : course.type === 'Huma' ? 'humanities' : '';
  };

  const reloadAll = () => {
    setDraftKey((key) => key + 1);
    setChangeKey((key) => key + 1);
    setBlockKey((key) => key + 1);
  };
  const slotChanged = (next, message) => {
    setToast(message);
    setSavedAt(new Date().toISOString());
    reloadAll();
  };
  const coursesLine = hasDraft ? `${plural(data.courses.length, 'course', 'courses')} · ${data.hours} hours` : '';
  const lockedText = processed
    ? `${name}'s schedule is processed, so slots can't be changed here. Reopen it to change them.`
    : inReview
      ? `${name}'s schedule is ready for review, so slots can't be changed here. Approve a slot-change request, or reopen the schedule after it is processed.`
      : hasDraft
        ? `The schedule is ${data.status}, so slots can't be changed here.`
        : '';

  const draftChanged = (next, message) => {
    setDraft({ status: 'ready', data: next, error: '' });
    setSavedAt(next.updatedAt || new Date().toISOString());
    setChangeKey((key) => key + 1);
    setOpen('');
    setToast(message);
  };

  const create = async () => {
    if (busy || !canCreate) return;
    if (coordinator) setEditing(true);
    setBusy('create');
    setActionError(null);
    try {
      const opened = normalizeDraft(await draftSchedulesApi.create(studentId, termId || undefined));
      const fresh = await draftSchedulesApi
        .get(studentId, opened.termId || undefined)
        .then(normalizeDraft)
        .catch(() => opened);
      setBuilding(true);
      setStepNo(1);
      setView('list');
      draftChanged(keepTerm(opened, fresh), `Draft opened for ${opened.term ? termName(opened.term) : 'this term'}. ${name} can't see it yet.`);
      setSavedAt(opened.updatedAt);
    } catch (err) {
      setActionError({ title: 'Could not open the draft', message: err.message });
    } finally {
      setBusy('');
    }
  };

  const save = async () => {
    if (busy || !editable || !canEdit) return;
    setBusy('save');
    setActionError(null);
    try {
      const next = normalizeDraft(await draftSchedulesApi.save(studentId, data.termId || undefined));
      setDraft({ status: 'ready', data: keepTerm(data, next), error: '' });
      setSavedAt(next.updatedAt || new Date().toISOString());
      // Saved: back to the draft so far (the timetable), where Edit draft picks it up again.
      setBuilding(false);
      setView('list');
      setStepNo(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setToast(`Draft saved. You can keep editing it later; ${name} still can't see it.`);
    } catch (err) {
      setActionError({ title: 'Could not save the draft', message: err.message });
    } finally {
      setBusy('');
    }
  };

  const uncovered = (validation?.issues || [])
    .map((issue) => /([A-Z]{2,5} \d{3,4}) must have paid or deferred extra-hours coverage/.exec(issue.message || '')?.[1])
    .filter(Boolean)
    .map((code) => [...mandatoryCourses, ...otherCourses].find((course) => course.code === code))
    .filter((course) => course?.id);
  const requestExtra = async () => {
    if (busy || !editable || !canEdit || uncovered.length === 0) return;
    setBusy('save');
    setActionError(null);
    try {
      await draftSchedulesApi.save(studentId, data.termId || undefined);
      navigate(`/advisor/students/${studentId}/extra-hours/new?courses=${uncovered.map((course) => course.id).join(',')}`);
    } catch (err) {
      setActionError({ title: 'Could not save the draft', message: err.message });
      setBusy('');
    }
  };

  const markReady = async () => {
    if (busy || !canMark) return;
    setBusy('ready');
    setReadyError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.markReady(studentId, data.termId || undefined));
      setDraft({ status: 'ready', data: keepTerm(data, next), error: '' });
      setSavedAt(next.updatedAt || new Date().toISOString());
      setValidation(null);
      setConfirming(false);
      setToast(`${name}'s schedule is Ready for Student Review. ${name} was notified and can see it read-only.`);
    } catch (err) {
      setReadyError(err.message);
      setChangeKey((key) => key + 1);
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    if (busy || !removing) return;
    setBusy('remove');
    setRemoveError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.removeCourse(studentId, data.termId || undefined, removing.id));
      draftChanged(keepTerm(data, next), `${removing.code} was removed from the draft.`);
      setRemoving(null);
    } catch (err) {
      setRemoveError(err.message);
    } finally {
      setBusy('');
    }
  };

  const removalSent = (course, created) => {
    setOpen('');
    setSentNow((current) => ({ ...current, [course.id]: created?.createdAt || new Date().toISOString() }));
    setToast(`Removal request for ${course.code} was sent. It stays mandatory until a coordinator approves it.`);
  };

  const blockingCount = validation?.blocking ?? 0;
  const markWhy = busy
    ? 'wait for the change to finish.'
    : !validation
      ? 'wait for the check to finish, then mark the draft ready.'
      : missing > 0
        ? `give every course its lecture, tutorial and lab (${plural(missing, 'slot', 'slots')} missing), then mark the draft ready.`
        : blockingCount > 0
          ? `fix the ${plural(blockingCount, 'problem', 'problems')}, then mark the draft ready for ${name}'s review.`
          : `finish the changes, then mark the draft ready for ${name}'s review.`;

  const pendingOf = (course) => (blockers.pendingSlots || []).find((r) => String(r.course?.id) === String(course.id));
  const pendingRequest = slotsFor ? pendingOf(slotsFor) : null;
  const sessions = hasDraft ? toSessions(data.courses) : [];

  const mainAction =
    editable && canEdit ? (
      <button
        type="button"
        className="btn pri"
        aria-haspopup="dialog"
        aria-describedby={canMark ? undefined : 'mark-why'}
        onClick={() => {
          setReadyError('');
          setConfirming(true);
        }}
        disabled={!canMark}
      >
        Mark ready for review…
      </button>
    ) : processable && !notMine ? (
      <button
        type="button"
        className="btn pri"
        aria-haspopup="dialog"
        onClick={() => setProcessing(true)}
        aria-describedby={blockReason ? 'process-why' : undefined}
        disabled={Boolean(blockReason) || blockers.status !== 'ready'}
      >
        Process schedule…
      </button>
    ) : null;

  const box = !hasDraft ? null : notMine && (processable || processed) ? (
    <NextBox warn>
      Only {name}'s assigned advisor{advisorName ? `, ${advisorName},` : ''} or a coordinator can process or reopen it.
    </NextBox>
  ) : processed ? (
    <NextBox turn={false}>Done. The schedule is final.</NextBox>
  ) : processable ? (
    blockReason ? (
      <ReasonBox id="process-why">
        <span>
          <b className="yt">Your turn:</b> {blockReason}
        </span>
      </ReasonBox>
    ) : (
      <NextBox>{name}'s schedule was marked ready for review. Process it to make it final.</NextBox>
    )
  ) : readOnly ? (
    <NextBox turn={false} icon="lock">
      Read-only. {advisorName || 'The advisor'} builds this draft. Process schedule appears here once they mark it ready for {name}'s review. Use Edit draft
      only if you must change it.
    </NextBox>
  ) : editable && canEdit ? (
    canMark ? (
      <NextBox>finish the changes and mark it ready for {name}'s review.</NextBox>
    ) : (
      <ReasonBox id="mark-why">
        <span>
          <b className="yt">Your turn:</b> {markWhy}
        </span>
      </ReasonBox>
    )
  ) : null;

  const chip = <ScheduleChip status={hasDraft ? data.status : draft.status === 'none' ? 'Not Started' : ''} />;

  const hoursLeft = hours ? Math.max(hours.remaining, 0) : null;
  const allCourses = [...mandatoryCourses, ...otherCourses];
  const project = data?.bachelorProject;
  const projectHere = Boolean(project?.included && project.season && project.season === data?.term?.season);
  const projectRow = projectHere
    ? {
        title: 'Bachelor project',
        sub: 'Max 2 core + 2 humanities with it',
        hours: '—',
        tag: <span className="chip blue">This term</span>
      }
    : null;
  const step = (n, label, done) => (
    <>
      <span className={`sbx-step${done ? ' done' : ''}`} aria-hidden="true">
        {done ? '✓' : n}
      </span>
      {label}
    </>
  );

  const steps = [
    {
      title: 'Mandatory courses',
      done: mandatoryDone === true && mandatoryCourses.length > 0,
      summary: [plural(mandatoryCourses.length, 'course', 'courses'), `${mandatoryHours} h`, 'failed and unattended courses go first'].join(' · '),
      right: editable && (
        <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => setOpen('mandatory')} disabled={!mandatory.ready || Boolean(busy)}>
          Choose mandatory courses…
        </button>
      ),
      body: (
        <>
          {mandatory.status === 'error' && <Failure title="Could not load the mandatory courses" message={mandatory.error} onRetry={mandatory.retry} />}
          {editable && mandatoryDone === false && (
            <div className="alert warn">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>
                {offeredLeftOut.map((course) => course.code).join(', ')} {offeredLeftOut.length === 1 ? 'is' : 'are'} offered this term but not in the draft.
                Choose the mandatory courses first.
              </span>
            </div>
          )}
          <BuilderCourses
            mode="courses"
            label="Mandatory courses in the draft"
            courses={mandatoryCourses}
            types={types}
            reasonOf={reasonOf}
            canChange={editable && canEdit}
            busy={busy}
            onSlots={setSlotsFor}
            empty={
              mandatory.ready && mandatory.candidates.length === 0 ? `${name} has no failed or unattended course.` : 'No mandatory course is in the draft yet.'
            }
          />
          {roleKey === 'advisor' && (
            <div className="row sbx-rm">
              <span className="mut">A mandatory course can only leave the draft if the coordinator approves a removal.</span>
              <button
                type="button"
                className="btn sm"
                aria-haspopup="dialog"
                disabled={!canRequestRemoval}
                aria-describedby={removalWhy ? 'removal-why' : undefined}
                onClick={() => setOpen('removal')}
              >
                Request a removal…
              </button>
              {removalWhy && <ReasonBox id="removal-why">{removalWhy}</ReasonBox>}
            </div>
          )}
        </>
      )
    },
    {
      title: 'Other courses',
      done: false,
      summary: [
        projectHere ? 'bachelor project' : null,
        plural(otherCourses.length, 'course', 'courses'),
        `${otherHours} h`,
        projectHere ? 'all extra hours' : hoursLeft == null ? null : hoursLeft > 0 ? `${hoursLeft} h left to add` : 'no hours left'
      ]
        .filter(Boolean)
        .join(' · '),
      right: editable && (
        <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => setOpen('eligible')} disabled={Boolean(busy)}>
          <i className="ic ic-plus" aria-hidden="true" />
          Add eligible course…
        </button>
      ),
      body: (
        <>
          {editable && !projectHere && hoursLeft === 0 && (
            <p className="sbx-hint">The allowed hours are used up. Another course needs approved extra hours first.</p>
          )}
          <BuilderCourses
            mode="courses"
            lead={projectRow}
            label="Other courses in the draft"
            courses={otherCourses}
            types={types}
            canChange={editable && canEdit}
            busy={busy}
            onSlots={setSlotsFor}
            onRemove={(course) => {
              setRemoveError('');
              setRemoving(course);
            }}
            empty="No other course yet. Add an eligible course once the mandatory courses are in."
          />
          {isAdvising && <BachelorProjectWindow studentId={studentId} draft={data} editable={editable} canEdit={canEdit} name={name} onSaved={draftChanged} />}
        </>
      )
    },
    {
      title: editable ? 'Pick the slots' : 'Slots',
      done: allCourses.length > 0 && missing === 0,
      summary:
        allCourses.length === 0
          ? 'add courses first'
          : missing > 0
            ? [plural(missing, 'slot', 'slots') + ' still to pick', ...notChosen(allCourses, types)].join(' · ')
            : 'every course has its lecture, tutorial and lab',
      right: null,
      body: (
        <BuilderCourses
          mode="slots"
          label="Lecture, tutorial and lab of every course in the draft"
          courses={allCourses}
          types={types}
          canChange={editable && canEdit}
          busy={busy}
          onSlots={setSlotsFor}
          empty="No course in the draft yet. Pick slots once the courses are chosen."
        />
      )
    },
    ...(editable
      ? [
          {
            title: 'Check and send for review',
            done: validation?.isValid === true,
            summary: !validation
              ? 'checking the draft'
              : validation.blocking > 0
                ? `${plural(validation.blocking, 'problem blocks', 'problems block')} "Mark ready"`
                : `nothing blocks it · ${name} sees it once it is marked ready`,
            right: null,
            body: null
          }
        ]
      : [])
  ];
  const at = Math.min(stepNo, steps.length) - 1;
  const current = steps[at];
  // The student's preferences only help while picking slots (step 3).
  const showPrefs = !viewOnly && !overview && at === 2;
  const onCheck = editable && !overview && view === 'list' && at === steps.length - 1;
  const goStep = (n) => {
    setStepNo(n);
    const bar = stepTop.current;
    if (!bar) return;
    const head = document.querySelector('.ph');
    const cover = head && getComputedStyle(head).position === 'sticky' ? head.getBoundingClientRect().height : 0;
    const top = bar.getBoundingClientRect().top;
    if (top < cover) window.scrollTo({ top: window.scrollY + top - cover - 12, behavior: 'smooth' });
  };

  const editDraft = () => {
    setView('list');
    setBuilding(true);
    goStep(1);
  };

  const stepPage = (
    <>
      <div className="row sbx-ph">
        <div className="sbx-pt">
          <span className="sbx-of">
            Step {at + 1} of {steps.length}
          </span>
          <h3 id="sbx-step-title">{step(at + 1, current.title, current.done)}</h3>
          <span className="sbx-sum">{current.summary}</span>
        </div>
        {current.right}
      </div>
      {current.body}
    </>
  );

  const checkBlock = editable ? (
    <div hidden={!onCheck}>
      <BuilderValidation studentId={studentId} termId={data.termId} refreshKey={changeKey} onLoaded={setValidation} />
    </div>
  ) : null;

  const sideActions = (
    <>
      {readOnly && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setEditing(true);
            setView('list');
          }}
        >
          Edit draft
        </button>
      )}
      {coordinator && editing && editable && (
        <button type="button" className="btn" onClick={() => setEditing(false)}>
          Done editing
        </button>
      )}
      {inReview && !notMine && (
        <Link className="btn" to={`${viewer.slotList}${student?.studentId ? `?search=${encodeURIComponent(student.studentId)}` : ''}`}>
          {name}'s slot-change requests →
        </Link>
      )}
      {processed && !notMine && viewer.history && (
        <Link className="btn" to={viewer.history(studentId)}>
          Schedule history →
        </Link>
      )}
      {processed && !notMine && (
        <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setReopening(true)}>
          Reopen schedule…
        </button>
      )}
    </>
  );

  return (
    <Shell
      path={[...staff.path, student?.fullName || 'STUDENT']}
      backTo={staff.listTo}
      help="Change slots… on a course picks its lecture, tutorial and lab. Seats left are live, and a group that clashes says which course it clashes with."
    >
      <div className="sbx-page">
        <PageHead
          title={student?.fullName || 'Schedule'}
          chip={chip}
          actions={
            <>
              {hours && (
                <span className="sbx-cmh">
                  Credit hours <b>{hours.selected}</b> of {hours.allowed + hours.extra} · {Math.max(hours.remaining, 0)} left
                </span>
              )}
              {sideActions}
              {!editable && mainAction}
            </>
          }
          box={box}
        />
        <RecordTabs studentId={studentId} current="schedule" isAdvising={isAdvising} student={student} failedStatus={profile.code}>
          {profile.status === 'error' && (
            <Failure title="Could not load this student" message={profile.error} onRetry={() => setProfileKey((key) => key + 1)} />
          )}

          {profile.status === 'ready' && !isAdvising && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col sb-g8">
                <b className="px">Not an advising student</b>
                <span>{student.fullName} is a normal student. Their schedule comes from a schedule template, not the builder.</span>
              </div>
            </div>
          )}

          {profile.status !== 'error' && !(profile.status === 'ready' && !isAdvising) && (
            <>
              {notMine && (
                <div className="alert info" role="status">
                  <i className="ic ic-user lg" aria-hidden="true" />
                  <span>
                    <b>Not your student.</b>{' '}
                    {advisorName ? (
                      <>
                        {name} is {advisorName}'s student{editable ? `, and ${advisorName} is still building this draft` : ''}. You can see the schedule so
                        far but not change it.
                      </>
                    ) : (
                      <>{name} has no advisor yet. Their advisor builds the schedule once one is assigned.</>
                    )}
                  </span>
                </div>
              )}

              {inReview && (
                <div className="rvband" role="status">
                  <span className="rv-eye" aria-hidden="true">
                    ◉
                  </span>
                  <span>
                    <b>{data.status === 'Change Request Pending' ? `${name} asked to change a slot` : `Ready for ${name}'s review`}</b>
                    {data.readyForReviewAt ? `Since ${dayMonth(data.readyForReviewAt)}, ${formatTime(data.readyForReviewAt)}.` : ''}
                  </span>
                </div>
              )}

              {editable && (reopenNote || data.status === 'Reopened') && (
                <div className="alert info" role="status">
                  <i className="ic ic-clock lg" aria-hidden="true" />
                  <div className="col sb-g6">
                    <b className="px">Reopened{data.version != null ? ` · version ${data.version}` : ''}</b>
                    <span>
                      {name} can't see the schedule until you mark it ready for review again. The courses, slots and seats were kept.
                      {reopenNote?.reason ? ` Reason: "${reopenNote.reason}"` : ''}
                    </span>
                  </div>
                </div>
              )}

              {locked && data.status === 'Pending Approval' && (
                <div className="alert warn" role="status">
                  <i className="ic ic-lock lg" aria-hidden="true" />
                  <div className="col sb-g6">
                    <b className="px">Waiting for the coordinator</b>
                    <span>An extra-hours request for {name} is waiting for the coordinator's decision, so the schedule is locked until then.</span>
                    <span>
                      <Link className="btn sm" to={roleKey === 'coordinator' ? '/coordinator/inbox/extra-hours' : '/advisor/plans'}>
                        {roleKey === 'coordinator' ? 'Extra-hours requests →' : 'Plans & requests →'}
                      </Link>
                    </span>
                  </div>
                </div>
              )}

              {actionError && <Failure title={actionError.title} message={actionError.message} extra="Nothing was changed. Try again in a moment." />}

              {draft.status === 'loading' && <Loading text="Loading the draft" />}
              {draft.status === 'error' && <Failure title="Could not load the draft" message={draft.error} onRetry={() => setDraftKey((key) => key + 1)} />}

              {draft.status === 'none' && (
                <div className="col sb-empty">
                  <b className="px">No draft{termLabel ? ` for ${termLabel}` : ''} yet</b>
                  <span>
                    Start a draft to choose {name}'s courses. {name} can't see it until it is marked Ready for Student Review.
                  </span>
                  <div className="row sb-create">
                    <button
                      type="button"
                      className="btn pri"
                      onClick={create}
<<<<<<< HEAD
                      aria-describedby={blockedHelp ? 'schedulebuilder-why-0' : undefined}
                      disabled={!canCreate || Boolean(busy) || profile.status !== 'ready'}
=======
                      disabled={!canEdit || Boolean(busy) || profile.status !== 'ready'}
>>>>>>> origin/main
                    >
                      <i className="ic ic-plus" aria-hidden="true" />
                      {busy === 'create' ? 'Starting…' : 'Start draft'}
                    </button>
                  </div>
                </div>
              )}

              {hasDraft && (
                <>
                  <div className="row sbx-top">
                    <BuilderHours studentId={studentId} termId={data.termId} refreshKey={changeKey} mandatoryHours={mandatoryHours} onLoaded={setHours} />
<<<<<<< HEAD
                    {(view === 'week' || at >= 2 || readOnly) && (
                      <div className="seg sbx-vseg" role="group" aria-label="Show the draft as">
                        {[
                          ['list', 'Course list', 'list', 'Courses with their lecture, tutorial and lab groups'],
                          ['week', 'Timetable', 'cal', 'Days and periods, like the GUC timetable']
                        ].map(([key, label, icon, tip]) => (
                          <button
                            key={key}
                            type="button"
                            className={view === key ? 'on' : undefined}
                            aria-pressed={view === key}
                            title={tip}
                            onClick={() => setView(key)}
                          >
                            <i className={`ic ic-${icon}`} aria-hidden="true" />
                            {label}
                          </button>
                        ))}
                      </div>
=======
                    {/* Steps 1 and 2 pick courses only; a timetable only means something once slots are picked (step 3 on). */}
                    {!viewOnly && !overview && (view === 'week' || at >= 2) && (
                    <div className="seg sbx-vseg" role="group" aria-label="Show the draft as">
                      {[
                        ['list', 'Course list', 'list', 'Courses with their lecture, tutorial and lab groups'],
                        ['week', 'Timetable', 'cal', 'Days and periods, like the GUC timetable']
                      ].map(([key, label, icon, tip]) => (
                        <button
                          key={key}
                          type="button"
                          className={view === key ? 'on' : undefined}
                          aria-pressed={view === key}
                          title={tip}
                          onClick={() => setView(key)}
                        >
                          <i className={`ic ic-${icon}`} aria-hidden="true" />
                          {label}
                        </button>
                      ))}
                    </div>
>>>>>>> origin/main
                    )}
                  </div>

                  <div className={`sbx-split ${!showPrefs ? 'solo' : panels.prefs ? '' : 'rail'}`.trim()}>
                    <div className="col sbx-main">
                      {/* Only when something still blocks processing; otherwise the header's Process button says enough. */}
                      {processable && blockers.status === 'ready' && blockReason && (
                        <div className="sbx-sect">
                          <Fold
                            title="Before processing"
                            summary={
                              blockers.status !== 'ready'
                                ? 'Checking'
                                : blockReason
                                  ? '1 thing still blocks it'
                                  : 'All 4 settled · validation is checked when you process'
                            }
                            id="builder.process"
                          >
                            <BeforeProcessing draft={data} blockers={blockers} name={name} slotPath={viewer.slotRequest} extraPath={viewer.extraRequest} />
                          </Fold>
                        </div>
                      )}

                      <div ref={stepTop} className="sbx-anchor" />

                      {/* Out of the draft (with the student, waiting, processed): no steps, just the timetable that was made. */}
                      {viewOnly && (
                        <section className="col sbx-body sbx-made" aria-label={`${name}'s schedule, ${termLabel}`}>
                          {sessions.length ? (
                            <WeeklyCalendar compact label={`${name}'s schedule, ${termLabel}`} sessions={sessions} />
                          ) : (
                            <div className="emp3">No lecture, tutorial or lab is chosen.</div>
                          )}
                        </section>
                      )}

                      {/* The open draft before editing: what is added so far as a timetable, and Edit draft to go to step 1. */}
                      {overview && (
                        <section className="col sbx-body sbx-made" aria-labelledby="sbx-sofar">
                          <div className="row sbx-ph">
                            <div className="sbx-pt">
                              <h3 id="sbx-sofar">Draft so far</h3>
                              <span className="sbx-sum">{coursesLine}</span>
                            </div>
                            <button type="button" className="btn pri" onClick={editDraft} disabled={Boolean(busy)}>
                              Edit draft
                            </button>
                          </div>
                          {sessions.length ? (
                            <WeeklyCalendar compact label={`${name}'s draft so far, ${termLabel}`} sessions={sessions} />
                          ) : (
                            <div className="emp3">No lecture, tutorial or lab is chosen yet.</div>
                          )}
                        </section>
                      )}

                      {!viewOnly && !overview && (
                      <section className="col sbx-body" aria-labelledby={view === 'list' ? 'sbx-step-title' : undefined}>
                        {view === 'list' ? (
                          stepPage
                        ) : sessions.length ? (
                          <WeeklyCalendar compact label={`${name}'s draft, ${termLabel}`} sessions={sessions} />
                        ) : (
                          <div className="emp3">No lecture, tutorial or lab is chosen yet.</div>
                        )}
                        {checkBlock}
                      </section>
                      )}

<<<<<<< HEAD
                      {((editable && !readOnly) || view === 'list') && (
=======
                      {!viewOnly && !overview && (
>>>>>>> origin/main
                        <div className="row sbx-foot">
                          {view === 'list' && (
                            <button
                              type="button"
                              className="btn"
<<<<<<< HEAD
                              onClick={() => goStep(at)}
                              disabled={at === 0}
                              aria-label={at > 0 ? `Back to step ${at}, ${steps[at - 1].title}` : 'Back'}
=======
                              onClick={() => (at === 0 ? setBuilding(false) : goStep(at))}
                              aria-label={at > 0 ? `Back to step ${at}, ${steps[at - 1].title}` : 'Back to the draft so far'}
>>>>>>> origin/main
                            >
                              <i className="ic ic-left" aria-hidden="true" />
                              Back
                            </button>
                          )}
                          {editable && savedAt && <span className="mut">Saved {formatRelative(savedAt).replace(/^Today, /, 'today at ')}</span>}
                          <span className="sp" />
                          {editable && !readOnly && (
                            <button type="button" className="btn" onClick={save} disabled={!canEdit || Boolean(busy)}>
                              {busy === 'save' ? 'Saving…' : 'Save draft'}
                            </button>
                          )}
                          {editable && roleKey === 'advisor' && isMine && uncovered.length > 0 && (view === 'week' || at === steps.length - 1) && (
                            <button type="button" className="btn" onClick={requestExtra} disabled={Boolean(busy)}>
                              {busy === 'save' ? 'Saving…' : 'Save and request extra hours'}
                              <i className="ic ic-left sbx-flip" aria-hidden="true" />
                            </button>
                          )}
                          {view === 'list' && at < steps.length - 1 ? (
                            <button
                              type="button"
                              className="btn pri"
                              onClick={() => goStep(at + 2)}
                              aria-label={`Next: step ${at + 2}, ${steps[at + 1].title}`}
                            >
                              Next
                              <i className="ic ic-left sbx-flip" aria-hidden="true" />
                            </button>
                          ) : (
                            editable && mainAction
                          )}
                        </div>
                      )}

                      {processed && (
                        <div className="sbx-sect">
                          <ProcessedPanel draft={data} student={student} name={name} entry={processedBy} processedAt={processedAt} coursesLine={coursesLine} />
                        </div>
                      )}
                    </div>

                    {showPrefs && (
                    <aside className="col sbx-side" aria-label="While you build">
                      {panels.prefs ? (
                        <PreferencesPanel
                          prefs={prefs}
                          name={name}
                          termLabel={termLabel}
                          onRetry={() => setPrefsKey((key) => key + 1)}
                          onHide={() => setPanels((p) => ({ ...p, prefs: false }))}
                        />
                      ) : (
                        <>
                          <button type="button" className="sbx-pbar alone" onClick={() => setPanels((p) => ({ ...p, prefs: true }))}>
                            <i className="ic ic-list" aria-hidden="true" />
                            <span>{name}'s preferences</span>
                            <b>+ Show</b>
                          </button>
                          <div className="sbx-vrail" role="group" aria-label="Hidden panels">
                            <button
                              type="button"
                              className="sbx-vtab"
                              onClick={() => setPanels((p) => ({ ...p, prefs: true }))}
                              aria-label={`Show ${name}'s preferences`}
                              title={`Show ${name}'s preferences`}
                            >
                              <i className="ic ic-list" aria-hidden="true" />
                              <span>Prefs</span>
                            </button>
                          </div>
                        </>
                      )}
                    </aside>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </RecordTabs>
        {(mainAction || box || processed || inReview) && (
          <div className="sbx-pin">
            {sideActions}
            {!editable && mainAction}
            {box}
          </div>
        )}
      </div>

      {open === 'mandatory' && hasDraft && (
        <MandatoryWindow
          studentId={studentId}
          draft={data}
          mandatory={mandatory}
          allowed={hours ? hours.allowed + hours.extra : null}
          name={name}
          canChange={canChange}
          onClose={() => setOpen('')}
          onChanged={draftChanged}
        />
      )}

      {open === 'eligible' && hasDraft && (
        <EligibleWindow
          studentId={studentId}
          draft={data}
          termLabel={termLabel}
          name={name}
          canChange={canChange}
          mandatoryReady={mandatoryDone}
          remaining={hours ? hours.remaining : null}
          allowed={hours ? hours.allowed + hours.extra : null}
          refreshKey={changeKey}
          onChanged={draftChanged}
          onClose={() => setOpen('')}
          requestTo={roleKey === 'advisor' && isMine ? `/advisor/students/${studentId}/extra-hours/new` : null}
        />
      )}

      {open === 'removal' && student && (
        <RemovalRequestModal
          student={student}
          candidates={mandatory.candidates.map((course) => ({ ...course, pending: course.id in pendingRemoval, pendingOn: pendingRemoval[course.id] || null }))}
          failedCount={mandatory.failedCount}
          onClose={() => setOpen('')}
          onSent={removalSent}
        />
      )}

      {slotsFor && hasDraft && (
        <BuilderSlotsModal
          studentId={studentId}
          termId={data.termId}
          course={slotsFor}
          name={name}
          locked={!(editable && canEdit)}
          lockedText={lockedText}
          pending={pendingRequest ? { type: pendingRequest.currentSlot?.type, submittedAt: pendingRequest.submittedAt } : null}
          requestTo={pendingRequest ? viewer.slotRequest(pendingRequest.id) : null}
          onChanged={slotChanged}
          onReloadDraft={reloadAll}
          onClose={() => setSlotsFor(null)}
        />
      )}

      {removing && (
        <Modal title={`Remove ${removing.code} from the draft?`} icon="warn" onClose={() => setRemoving(null)} busy={busy === 'remove'}>
          <p className="sbx-m0">
            Its lecture, tutorial and lab seats are given back, and {removing.hours ?? 'its'} hours are freed. You can add it again later if seats are left.
          </p>
          <WhatHappens
            items={[
              { kind: 'n', text: `${removing.code} leaves ${name}'s draft` },
              { kind: 'y', text: `Its seats are given back and ${removing.hours ?? 'its'} hours are freed` },
              { kind: 'd', text: 'You can add it again later if it is still eligible and seats are left' }
            ]}
            footnote="You can undo this by adding the course again."
          />
          {removeError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col sb-g6">
                <b className="px">Could not remove the course</b>
                <span>{removeError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row sb-g12 sbx-end">
            <button type="button" className="btn" onClick={() => setRemoving(null)} disabled={busy === 'remove'} data-autofocus>
              Keep it
            </button>
            <button type="button" className="btn dan" onClick={remove} disabled={busy === 'remove'}>
              {busy === 'remove' ? 'Removing…' : 'Remove course'}
            </button>
          </div>
        </Modal>
      )}

      {confirming && hasDraft && (
        <Modal title={`Mark ${name}'s schedule ready for review?`} icon="check" onClose={() => setConfirming(false)} busy={busy === 'ready'}>
          <dl className="dl">
            <dt>Student</dt>
            <dd>{[student?.fullName, student?.studentId].filter(Boolean).join(' · ')}</dd>
            <dt>Term</dt>
            <dd>{termLabel || '—'}</dd>
            <dt>Courses</dt>
            <dd>
              {plural(data.courses.length, 'course', 'courses')} · {data.hours} credit hours
            </dd>
            <dt>Check</dt>
            <dd>
              {validation
                ? `${validation.blocking > 0 ? plural(validation.blocking, 'blocking issue', 'blocking issues') : 'No blocking issues'} · ${plural(validation.notes, 'note', 'notes')}`
                : 'Checking again'}
            </dd>
          </dl>
          <WhatHappens
            items={[
              { kind: 'y', text: `${name} is notified and sees the schedule read-only` },
              { kind: 'y', text: `${name} can ask for slot changes until it is processed` },
              { kind: 'n', text: "You can't change courses or slots while it is with the student" }
            ]}
            footnote="You can't take it back from here. A change goes through a slot-change request."
          />
          {readyError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col sb-g6">
                <b className="px">Could not mark it ready</b>
                <span>{readyError}</span>
                <span>Nothing was changed. The issues were checked again.</span>
              </div>
            </div>
          )}
          <div className="row sb-g12 sbx-end">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy === 'ready'} data-autofocus>
              Keep it
            </button>
            <button type="button" className="btn pri" onClick={markReady} disabled={busy === 'ready' || !canMark}>
              <i className="ic ic-check" aria-hidden="true" />
              {busy === 'ready' ? 'Marking…' : readyError ? 'Try again' : 'Mark ready'}
            </button>
          </div>
        </Modal>
      )}

      {processing && processable && (
        <ProcessModal
          studentId={studentId}
          draft={data}
          name={name}
          onClose={() => setProcessing(false)}
          onReload={reloadAll}
          onDone={(result) => {
            setProcessing(false);
            setProcessedAt(result?.processedAt || new Date().toISOString());
            setToast(`Processed. ${name} got an alert and can download it.`);
            reloadAll();
          }}
        />
      )}

      {reopening && processed && (
        <ReopenModal
          studentId={studentId}
          draft={data}
          name={name}
          onClose={() => setReopening(false)}
          onAlready={() => {
            setReopening(false);
            setToast('It was already reopened. The page now shows the draft.');
            reloadAll();
          }}
          onDone={(result, reason) => {
            setReopening(false);
            setReopenNote({ reason });
            setProcessedAt(null);
            setToast(`Reopened as version ${result?.version ?? (data.version ?? 0) + 1}. ${name} was told why.`);
            reloadAll();
          }}
        />
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
