import { useCallback, useEffect, useState } from 'react';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import BuilderHours from './BuilderHours.jsx';
import BuilderMandatory from './BuilderMandatory.jsx';
import BuilderEligible from './BuilderEligible.jsx';
import BuilderValidation from './BuilderValidation.jsx';
import BachelorProjectWindow from './BachelorProjectWindow.jsx';
import BuilderCourses, { missingSlots, useOfferingTypes } from './BuilderCourses.jsx';
import { BeforeProcessing, ProcessModal, ProcessedPanel, ReopenModal, blockerText, useProcessBlockers, useProcessedBy } from './BuilderProcess.jsx';
import Fold from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { preferencesApi } from '../../services/preferencesApi.js';
import { EDITABLE, PROCESSABLE, keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDate, formatDateTime, formatTime } from '../../utils/formatDate.js';
import { dayMonth } from '../../utils/swap.js';
import { daysOffText, groupText, listText, overlaps, rangeText, toForm } from '../../utils/preferences.js';
import { PERIODS } from '../../utils/offerings.js';
import WeekPlanner, { ChoicesSummary } from '../../components/paper/WeekPlanner.jsx';
import { statusChipClass } from '../../utils/statusChips.js';
import './ScheduleBuilderPage.css';

const VIEWERS = {
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'SCHEDULE_BUILDER'],
    backTo: (id) => `/advisor/students/${id}`,
    slotRequest: (id) => `/advisor/plans/slot-changes/${encodeURIComponent(id)}`,
    slotList: '/advisor/plans/slot-changes',
    extraRequest: (id) => `/advisor/plans/extra-hours/${encodeURIComponent(id)}`,
    history: null
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'SCHEDULE_BUILDER'],
    backTo: (id) => `/coordinator/people/${id}`,
    slotRequest: (id) => `/coordinator/inbox/slot-changes/${encodeURIComponent(id)}`,
    slotList: '/coordinator/inbox/slot-changes',
    extraRequest: (id) => `/coordinator/inbox/extra-hours/${encodeURIComponent(id)}`,
    history: (id) => `/coordinator/people/${id}/records#schedule-history`
  }
};

const STATUS_LABEL = { 'Ready for Student Review': 'Ready for review' };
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

function plannerOf(form) {
  const days = {};
  form.preferredDays.forEach((day) => (days[day] = 'Prefer'));
  form.avoidedDays.forEach((day) => (days[day] = 'Avoid'));
  const periods = {};
  PERIODS.forEach((period) => {
    const range = { start: period.startTime, end: period.endTime };
    if (form.avoidedTimeRanges.some((r) => overlaps(r, range))) periods[period.label] = 'Avoid';
    else if (form.preferredTimeRanges.some((r) => overlaps(r, range))) periods[period.label] = 'Prefer';
  });
  return { days, periods };
}

function PreferencesWindow({ prefs, student, termLabel, onRetry }) {
  const form = prefs.data ? toForm(prefs.data) : null;
  const name = firstName(student);
  const summary =
    prefs.status === 'ready'
      ? prefs.data.updatedAt
        ? `Last updated ${formatDateTime(prefs.data.updatedAt)}`
        : 'Submitted'
      : prefs.status === 'none'
        ? 'None submitted'
        : prefs.status === 'loading'
          ? 'Loading…'
          : 'Not loaded';
  const planner = form ? plannerOf(form) : null;
  return (
    <section id="preferences" className="win sbp-win sb-prefs" aria-label={`${name}'s preferences`}>
      <div className="sect">
        <Fold id="builder.preferences" title={`${name}'s preferences`} summary={summary}>
          <div className="col sb-section sb-blk">
            {prefs.status === 'loading' && <Loading text="Loading the preferences" />}
            {prefs.status === 'error' && <Failure title="Could not load the preferences" message={prefs.error} onRetry={onRetry} />}
            {prefs.status === 'none' && (
              <p className="sb-m0">
                {name} has not submitted preferences{termLabel ? ` for ${termLabel}` : ''}. The draft can still be built.
              </p>
            )}
            {prefs.status === 'ready' && form && (
              <>
                <WeekPlanner small term={termLabel} days={planner.days} periods={planner.periods} label={`The week as ${name} asked for it`} />
                <ChoicesSummary
                  small
                  label={`${name}'s choices`}
                  rows={[
                    ['Preferred times', listText(form.preferredTimeRanges, rangeText)],
                    ['Avoided times', listText(form.avoidedTimeRanges, rangeText)],
                    ['Groups', listText(form.preferredGroups, groupText)],
                    ['Days off', daysOffText(form.desiredDaysOff)],
                    ['Note', form.note.trim() || 'No note']
                  ]}
                />
                <span className="help">Number 1 matters most. Preferences are not guaranteed and never override academic rules.</span>
              </>
            )}
          </div>
        </Fold>
      </div>
    </section>
  );
}

export default function ScheduleBuilderPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;
  const myId = user?.id ?? user?._id;
  const currentTerm = useCurrentTerm();

  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '' });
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
  const [changeKey, setChangeKey] = useState(0);
  const [remaining, setRemaining] = useState(null);
  const [mandatoryReady, setMandatoryReady] = useState(null);
  const [validation, setValidation] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [readyError, setReadyError] = useState('');
  const [blockKey, setBlockKey] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [processedAt, setProcessedAt] = useState(null);
  const [reopenNote, setReopenNote] = useState(null);
  const [folds, setFolds] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    setProfile({ status: 'loading', data: null, error: '' });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setProfile({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setProfile({ status: 'error', data: null, error: err.message });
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
  const canEdit = roleKey === 'coordinator' || isMine;
  const data = draft.data;
  const hasDraft = draft.status === 'ready';
  const editable = hasDraft && EDITABLE.includes(data.status);
  const locked = hasDraft && !editable;
  const name = firstName(student);
  const blockedHelp = !canEdit ? `Only ${name}'s assigned advisor can build this draft.` : '';
  const canChange = editable && canEdit && !busy;
  const canMark = canChange && validation?.isValid === true;
  const processable = hasDraft && PROCESSABLE.includes(data.status);
  const processed = hasDraft && data.status === 'Processed';
  const inReview = hasDraft && REVIEW.includes(data.status);
  const advisorName = student?.assignedAdvisor?.fullName;
  const notMine = roleKey === 'advisor' && profile.status === 'ready' && !isMine;
  const types = useOfferingTypes(studentId, data?.termId, hasDraft ? data.courses : []);
  const blockers = useProcessBlockers(studentId, hasDraft && isAdvising, `${blockKey}-${changeKey}`);
  const processedBy = useProcessedBy(studentId, processed, roleKey === 'coordinator', changeKey);
  const blockReason = processable ? blockerText(blockers, name) : '';
  const missing = hasDraft ? missingSlots(data.courses, types) : 0;
  const allKnown = hasDraft && data.courses.every((course) => Array.isArray(types[course.id]));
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
  const coursesLine = hasDraft
    ? `${plural(data.courses.length, 'course', 'courses')} · ${data.hours} hours${allKnown && missing === 0 && data.courses.length > 0 ? ' · every slot assigned' : ''}`
    : '';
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
    setToast(message);
  };

  const create = async () => {
    if (busy || !canEdit) return;
    setBusy('create');
    setActionError(null);
    try {
      const opened = normalizeDraft(await draftSchedulesApi.create(studentId, termId || undefined));
      const view = await draftSchedulesApi.get(studentId, opened.termId || undefined).then(normalizeDraft).catch(() => opened);
      draftChanged(keepTerm(opened, view), `Draft opened for ${opened.term ? termName(opened.term) : 'this term'}. ${name} can't see it yet.`);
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
      setToast(`Draft saved. You can keep editing it later; ${name} still can't see it.`);
    } catch (err) {
      setActionError({ title: 'Could not save the draft', message: err.message });
    } finally {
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

  const blockingCount = validation?.blocking ?? 0;
  const barNote =
    blockedHelp ||
    (locked
      ? `${data.status}: nothing can be changed or saved.`
      : !validation
        ? 'Changes are kept as you make them. The schedule can be marked ready once the check below finishes with nothing blocking.'
        : blockingCount > 0
          ? `Fix the ${plural(blockingCount, 'problem', 'problems')} listed under Problems before marking the schedule ready. Save draft keeps it as an incomplete Draft.`
          : `Nothing blocks review. Marking it ready lets ${name} see it read-only; Save draft keeps it hidden as a Draft.`);

  const markWhy = busy
    ? 'wait for the change to finish.'
    : !validation
      ? 'wait for the check to finish, then mark the draft ready.'
      : missing > 0
        ? `give every course its lecture, tutorial and lab (${plural(missing, 'slot', 'slots')} missing), then mark the draft ready.`
        : blockingCount > 0
          ? `fix the ${plural(blockingCount, 'problem', 'problems')}, then mark the draft ready for ${name}'s review.`
          : `finish the changes, then mark the draft ready for ${name}'s review.`;

  const statusText = hasDraft ? data.status : draft.status === 'none' ? 'Not Started' : '–';

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly ? viewer.backTo(studentId) : undefined}
      help={editable || !hasDraft ? "Every change is kept as you make it. Save draft when you stop for now." : "This schedule is past the draft stage, so it is read-only here."}
    >
      <PageHead
        title="Schedule builder"
        chip={hasDraft ? <span className={statusChipClass(data.status)}>{STATUS_LABEL[data.status] || data.status}</span> : null}
        subtitle={
          student
            ? [student.fullName, student.studentId, termLabel, hasDraft && data.version != null ? `version ${data.version}` : null].filter(Boolean).join(' · ')
            : "Build an advising student's draft schedule."
        }
        actions={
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
            <>
              {inReview && (
                <Link className="btn" to={`${viewer.slotList}${student?.studentId ? `?search=${encodeURIComponent(student.studentId)}` : ''}`}>
                  {name}'s slot-change requests →
                </Link>
              )}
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
            </>
          ) : processed && !notMine ? (
            <>
              {viewer.history && (
                <Link className="btn" to={viewer.history(studentId)}>
                  Schedule history →
                </Link>
              )}
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setReopening(true)}>
                Reopen schedule…
              </button>
            </>
          ) : null
        }
        box={
          !hasDraft ? null : notMine && (processable || processed) ? (
            <NextBox warn>
              Only {name}'s assigned advisor{advisorName ? `, ${advisorName},` : ''} or a coordinator can process or reopen it.
            </NextBox>
          ) : processed ? (
            <NextBox turn={false}>Done. The schedule is final.</NextBox>
          ) : processable ? (
            blockReason ? (
              <ReasonBox id="process-why">
                <b>Your turn:</b> {blockReason}
              </ReasonBox>
            ) : (
              <NextBox>{name}'s schedule was marked ready for review. Process it to make it final.</NextBox>
            )
          ) : editable && canEdit ? (
            canMark ? (
              <NextBox>finish the changes and mark it ready for {name}'s review.</NextBox>
            ) : (
              <ReasonBox id="mark-why">
                <b>Your turn:</b> {markWhy}
              </ReasonBox>
            )
          ) : null
        }
      />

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
          <div className="row sb-line">
            <span className="px sb-key">Status</span>
            <span className={statusChipClass(statusText)}>{statusText}</span>
            {termLabel && (
              <>
                <span className="px sb-key">Term</span>
                <span>{termLabel}</span>
              </>
            )}
            {savedAt && (
              <>
                <span className="px sb-key">Last saved</span>
                <span>{formatDateTime(savedAt)}</span>
              </>
            )}
          </div>

          {inReview && (
            <div className="rvband" role="status">
              <span className="rv-eye" aria-hidden="true">
                ◉
              </span>
              <span>
                <b>
                  With {name} for review{data.readyForReviewAt ? ` since ${dayMonth(data.readyForReviewAt)}, ${formatTime(data.readyForReviewAt)}` : ''}
                </b>
                {name} sees this schedule read-only and can ask to change a slot
                {currentTerm?.advisingDeadline ? ` until ${dayMonth(currentTerm.advisingDeadline)}` : ' until the advising deadline'}. Slots are locked
                here; a change happens by approving a slot-change request.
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
                <b className="px">{data.status === 'Pending Approval' ? 'Waiting for the coordinator' : "This schedule can't be edited now"}</b>
                <span>
                  {data.status === 'Pending Approval'
                    ? `An extra-hours request for ${name} is waiting for the coordinator's decision, so the schedule is locked until then.`
                    : `It is ${data.status}. Courses can only change while the schedule is a Draft or Reopened.`}
                </span>
                {data.status === 'Pending Approval' && (
                  <span>
                    <Link className="btn sm" to={roleKey === 'coordinator' ? '/coordinator/inbox/extra-hours' : '/advisor/plans'}>
                      {roleKey === 'coordinator' ? 'Open extra-hours requests' : 'Open Plans & requests'}
                    </Link>
                  </span>
                )}
              </div>
            </div>
          )}

          {actionError && (
            <Failure
              title={actionError.title}
              message={actionError.message}
              extra="Nothing was changed. Try again in a moment."
            />
          )}

          <div className="sb-main">
            <div className="col sb-col">
              {draft.status === 'loading' && (
                <Window title="Draft schedule" icon="cal">
                  <Loading text="Loading the draft" />
                </Window>
              )}

              {draft.status === 'error' && (
                <Failure title="Could not load the draft" message={draft.error} onRetry={() => setDraftKey((key) => key + 1)} />
              )}

              {draft.status === 'none' && (
                <Window title="Draft schedule" icon="cal">
                  <div className="col sb-empty">
                    <b className="px">No draft{termLabel ? ` for ${termLabel}` : ''} yet</b>
                    <span>
                      Open a draft to start choosing {name}'s courses. {name} can't see it until it is marked Ready for Student Review.
                    </span>
                    <div className="row sb-create">
                      <button type="button" className="btn pri" onClick={create} aria-describedby="schedulebuilder-why-0" disabled={!canEdit || Boolean(busy) || profile.status !== 'ready'}>
                        <i className="ic ic-plus" aria-hidden="true" />
                        {busy === 'create' ? 'Opening…' : 'Create draft'}
                      </button>
                      {blockedHelp && <ReasonBox id="schedulebuilder-why-0">{blockedHelp}</ReasonBox>}
                    </div>
                  </div>
                </Window>
              )}

              {editable && (
                <BuilderHours studentId={studentId} termId={data.termId} refreshKey={changeKey} onLoaded={(hours) => setRemaining(hours.remaining)} />
              )}

              {editable && (
                <BuilderCourses
                  studentId={studentId}
                  draft={data}
                  types={types}
                  name={name}
                  editable={editable}
                  canEdit={canEdit}
                  busy={busy}
                  lockedText={lockedText}
                  pending={blockers.pendingSlots}
                  requestPath={viewer.slotRequest}
                  onRemove={(course) => {
                    setRemoveError('');
                    setRemoving(course);
                  }}
                  onChanged={slotChanged}
                  onReloadDraft={reloadAll}
                />
              )}

              {processable && (
                <section className="win sbp-win">
                  <div className="sect">
                    <Fold
                      title="Before processing"
                      summary={
                        blockers.status !== 'ready'
                          ? 'Checking'
                          : blockReason
                            ? '1 thing still blocks it'
                            : 'All 4 settled · validation is checked when you process'
                      }
                      open={folds.chk ?? Boolean(blockReason)}
                      onToggle={() => setFolds((f) => ({ ...f, chk: !(f.chk ?? Boolean(blockReason)) }))}
                    >
                      <BeforeProcessing draft={data} blockers={blockers} name={name} slotPath={viewer.slotRequest} extraPath={viewer.extraRequest} />
                    </Fold>
                  </div>
                </section>
              )}

              {processed && (
                <Window title="Processed schedule" icon="check">
                  <ProcessedPanel draft={data} student={student} name={name} entry={processedBy} processedAt={processedAt} coursesLine={coursesLine} />
                </Window>
              )}

              {locked && (
                <section className="win sbp-win">
                  <div className="sect">
                    <Fold
                      title="Courses"
                      summary={coursesLine}
                      id="builder.courses"
                      defaultOpen={false}
                    >
                      <BuilderCourses
                        bare
                        studentId={studentId}
                        draft={data}
                        types={types}
                        name={name}
                        editable={false}
                        canEdit={canEdit}
                        busy={busy}
                        lockedText={lockedText}
                        pending={blockers.pendingSlots}
                        requestPath={viewer.slotRequest}
                        onRemove={() => {}}
                        onChanged={slotChanged}
                        onReloadDraft={reloadAll}
                      />
                    </Fold>
                  </div>
                </section>
              )}

              {hasDraft && isAdvising && (
                <BachelorProjectWindow
                  studentId={studentId}
                  draft={data}
                  editable={editable}
                  canEdit={canEdit}
                  name={name}
                  onSaved={draftChanged}
                />
              )}

              {editable && (
                <BuilderMandatory
                  studentId={studentId}
                  draft={data}
                  termLabel={termLabel}
                  name={name}
                  canChange={canChange}
                  refreshKey={changeKey}
                  onChanged={draftChanged}
                  onStatus={setMandatoryReady}
                />
              )}

              {editable && (
                <BuilderEligible
                  studentId={studentId}
                  draft={data}
                  termLabel={termLabel}
                  name={name}
                  canChange={canChange}
                  mandatoryReady={mandatoryReady}
                  remaining={remaining}
                  refreshKey={changeKey}
                  onChanged={draftChanged}
                  requestTo={roleKey === 'advisor' && isMine ? `/advisor/students/${studentId}/extra-hours/new` : null}
                />
              )}

            </div>

            <aside className="col sb-side" aria-label="Preferences and problems">
              <PreferencesWindow prefs={prefs} student={student} termLabel={termLabel} onRetry={() => setPrefsKey((key) => key + 1)} />
              {editable && <BuilderValidation studentId={studentId} termId={data.termId} refreshKey={changeKey} onLoaded={setValidation} />}
            </aside>
          </div>

          {editable && (
            <div className="row sb-bar">
              <span className="sb-note" aria-live="polite">{barNote}</span>
              <button type="button" className="btn" onClick={save} disabled={!editable || !canEdit || Boolean(busy)}>
                <i className="ic ic-disk" aria-hidden="true" />
                {busy === 'save' ? 'Saving…' : 'Save draft'}
              </button>
            </div>
          )}
        </>
      )}

      {removing && (
        <Modal title={`Remove ${removing.code} from the draft?`} icon="warn" onClose={() => setRemoving(null)} busy={busy === 'remove'}>
          <dl className="dl">
            <dt>Course</dt>
            <dd>
              {removing.code} · {removing.name}
            </dd>
            <dt>Credit hours</dt>
            <dd>{removing.hours ?? '—'}</dd>
            <dt>Slots</dt>
            <dd>{removing.slots.length > 0 ? removing.slots.join(' · ') : 'None assigned yet'}</dd>
          </dl>
          <WhatHappens
            items={[
              { kind: 'n', text: `${removing.code} leaves ${name}'s draft` },
              { kind: 'y', text: `Its lecture, tutorial and lab seats are given back, and ${removing.hours ?? 'its'} hours are freed` },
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
          <div className="row sb-g12">
            <button type="button" className="btn" onClick={() => setRemoving(null)} disabled={busy === 'remove'} data-autofocus>
              Keep it
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={remove} disabled={busy === 'remove'}>
              <i className="ic ic-x" aria-hidden="true" />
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
          <div className="row sb-g12">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy === 'ready'} data-autofocus>
              Keep it
            </button>
            <span className="sp" />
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
