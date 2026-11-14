import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import BuilderHours from './BuilderHours.jsx';
import BuilderMandatory from './BuilderMandatory.jsx';
import BuilderEligible from './BuilderEligible.jsx';
import BuilderValidation from './BuilderValidation.jsx';
import BachelorProjectWindow from './BachelorProjectWindow.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { preferencesApi } from '../../services/preferencesApi.js';
import { EDITABLE, keepTerm, normalizeDraft } from '../../utils/draftSchedule.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import { daysOffText, groupText, listText, rangeText, toForm } from '../../utils/preferences.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './ScheduleBuilderPage.css';

const VIEWERS = {
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'SCHEDULE_BUILDER'],
    backTo: (id) => `/advisor/students/${id}`
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'SCHEDULE_BUILDER'],
    backTo: (id) => `/coordinator/people/${id}/advising`
  }
};

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const firstName = (student) => student?.fullName?.replace(/^Dr\.?\s+/i, '').split(' ')[0] || 'The student';

function Loading({ text }) {
  return (
    <div className="col sb-state" role="status">
      <p className="px" style={{ margin: 0, fontSize: 13 }}>
        {text}
        <span className="cur" style={{ marginLeft: 8 }} />
      </p>
    </div>
  );
}

function Failure({ title, message, onRetry, extra }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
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

function PreferencesWindow({ prefs, student, termLabel, onRetry }) {
  const form = prefs.data ? toForm(prefs.data) : null;
  return (
    <Window title={`${firstName(student)}'s preferences`} icon="list">
      {prefs.status === 'loading' && <Loading text="Loading the preferences" />}
      {prefs.status === 'error' && <Failure title="Could not load the preferences" message={prefs.error} onRetry={onRetry} />}
      {prefs.status === 'none' && (
        <div className="empty">
          <b className="px">No preferences</b>
          <br />
          {firstName(student)} has not submitted preferences{termLabel ? ` for ${termLabel}` : ''}. The draft can still be built.
        </div>
      )}
      {prefs.status === 'ready' && form && (
        <div className="col" style={{ gap: 12 }}>
          <dl className="sb-pref">
            <dt>Preferred days</dt>
            <dd>{listText(form.preferredDays)}</dd>
            <dt>Avoided days</dt>
            <dd>{listText(form.avoidedDays)}</dd>
            <dt>Preferred times</dt>
            <dd>{listText(form.preferredTimeRanges, rangeText)}</dd>
            <dt>Avoided times</dt>
            <dd>{listText(form.avoidedTimeRanges, rangeText)}</dd>
            <dt>Groups</dt>
            <dd>{listText(form.preferredGroups, groupText)}</dd>
            <dt>Days off</dt>
            <dd>{daysOffText(form.desiredDaysOff)}</dd>
            <dt>Note</dt>
            <dd>{form.note.trim() || <span className="mut">No note</span>}</dd>
          </dl>
          <span className="help">
            {prefs.data.updatedAt ? `Submitted ${formatDate(prefs.data.updatedAt)}. ` : ''}Number 1 matters most. Preferences are not
            guaranteed and never override academic rules.
          </span>
        </div>
      )}
    </Window>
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
    setDraft({ status: 'loading', data: null, error: '' });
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

  const columns = [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0, 1fr)',
      render: (course) => (
        <>
          <b style={{ fontWeight: 400 }}>{course.code}</b>
          <span className="sub">{course.name}</span>
        </>
      )
    },
    { key: 'hours', header: 'Hours', width: '90px', render: (course) => course.hours ?? '—' },
    {
      key: 'type',
      header: 'Type',
      width: '150px',
      render: (course) => (
        <span className="row wrap" style={{ gap: 6 }}>
          {course.mandatory && <span className="chip red">Mandatory</span>}
          {/* req 60: humanities count separately with the bachelor project */}
          {course.type === 'Huma' && <span className="chip violet">Humanities</span>}
        </span>
      )
    },
    {
      key: 'slots',
      header: 'Slots',
      width: '230px',
      render: (course) =>
        course.slots.length > 0 ? (
          <span className="row sb-slots">
            {course.slots.map((slot) => (
              <span key={slot} className="tag">
                {slot}
              </span>
            ))}
          </span>
        ) : (
          <span className="mut">No slots yet</span>
        )
    },
    {
      key: 'action',
      header: '',
      width: '140px',
      render: (course) =>
        course.mandatory ? (
          <span className="row sb-stays">
            <i className="ic ic-lock" aria-hidden="true" />
            Stays
          </span>
        ) : (
          <button
            type="button"
            className="btn sm"
            disabled={!editable || !canEdit || Boolean(busy)}
            onClick={() => {
              setRemoveError('');
              setRemoving(course);
            }}
            aria-label={`Remove ${course.code} from the draft`}
          >
            <i className="ic ic-x" aria-hidden="true" />
            Remove
          </button>
        )
    }
  ];

  const blockingCount = validation?.blocking ?? 0;
  const barNote =
    blockedHelp ||
    (locked
      ? `${data.status}: nothing can be changed or saved.`
      : !validation
        ? 'Changes are kept as you make them. The schedule can be marked ready once the check below finishes with nothing blocking.'
        : blockingCount > 0
          ? `Fix the ${plural(blockingCount, 'blocking issue', 'blocking issues')} in Validation issues before marking the schedule ready. Save draft keeps it as an incomplete Draft.`
          : `Nothing blocks review. Marking it ready lets ${name} see it read-only; Save draft keeps it hidden as a Draft.`);

  const statusText = hasDraft ? data.status : draft.status === 'none' ? 'Not Started' : '–';

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly ? viewer.backTo(studentId) : undefined}
      tip="Every change is kept as you make it. Save draft when you stop for now."
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] },
        { label: 'STUDENT', value: student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        {
          label: 'DRAFT',
          value: hasDraft ? `${plural(data.courses.length, 'course', 'courses')} · ${data.hours} hours` : draft.status === 'none' ? 'No draft yet' : '–'
        }
      ]}
    >
      <PageHead
        title="Schedule builder"
        subtitle={student ? [student.fullName, student.studentId, termLabel].filter(Boolean).join(' · ') : "Build an advising student's draft schedule."}
      />
      {isAdvising && <StudentRecordTabs studentId={studentId} current="builder" isAdvising />}

      {profile.status === 'error' && (
        <Failure title="Could not load this student" message={profile.error} onRetry={() => setProfileKey((key) => key + 1)} />
      )}

      {profile.status === 'ready' && !isAdvising && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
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

          {locked && (
            <div className="alert warn" role="status">
              <i className="ic ic-lock lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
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
                <Window title="DRAFT.DB" icon="cal">
                  <Loading text="Loading the draft" />
                </Window>
              )}

              {draft.status === 'error' && (
                <Failure title="Could not load the draft" message={draft.error} onRetry={() => setDraftKey((key) => key + 1)} />
              )}

              {draft.status === 'none' && (
                <Window title="DRAFT.DB" icon="cal">
                  <div className="col sb-empty">
                    <b className="px">No draft{termLabel ? ` for ${termLabel}` : ''} yet</b>
                    <span>
                      Open a draft to start choosing {name}'s courses. {name} can't see it until it is marked Ready for Student Review.
                    </span>
                    <div className="row sb-create">
                      <button type="button" className="btn pri" onClick={create} disabled={!canEdit || Boolean(busy) || profile.status !== 'ready'}>
                        <i className="ic ic-plus" aria-hidden="true" />
                        {busy === 'create' ? 'Opening…' : 'Create draft'}
                      </button>
                      {blockedHelp && <span className="help">{blockedHelp}</span>}
                    </div>
                  </div>
                </Window>
              )}

              {editable && (
                <BuilderHours studentId={studentId} termId={data.termId} refreshKey={changeKey} onLoaded={(hours) => setRemaining(hours.remaining)} />
              )}

              {hasDraft && (
                <Window
                  title="DRAFT_COURSES.DB"
                  icon="cal"
                  footer={
                    <>
                      <span aria-live="polite">
                        {plural(data.courses.length, 'course', 'courses')} · {data.hours} credit hours
                      </span>
                      <span className="sp" />
                      <span className="mut">Mandatory courses can't be removed here: request a removal on Advising details.</span>
                    </>
                  }
                >
                  <DataTable
                    label="Courses in this draft"
                    className="sb-table"
                    columns={columns}
                    rows={data.courses}
                    getRowKey={(course) => course.id || course.code}
                    emptyTitle="No courses yet"
                    emptyMessage="Choose the mandatory courses below first, then add other eligible courses."
                  />
                </Window>
              )}

              {/* req 60: add the bachelor project and choose Winter or Spring */}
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

              {editable && <BuilderValidation studentId={studentId} termId={data.termId} refreshKey={changeKey} onLoaded={setValidation} />}
            </div>

            <PreferencesWindow prefs={prefs} student={student} termLabel={termLabel} onRetry={() => setPrefsKey((key) => key + 1)} />
          </div>

          {hasDraft && (
            <div className="row sb-bar">
              <span className="sb-note" aria-live="polite">{barNote}</span>
              <button type="button" className="btn" onClick={save} disabled={!editable || !canEdit || Boolean(busy)}>
                <i className="ic ic-disk" aria-hidden="true" />
                {busy === 'save' ? 'Saving…' : 'Save draft'}
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  setReadyError('');
                  setConfirming(true);
                }}
                disabled={!canMark}
              >
                <i className="ic ic-check" aria-hidden="true" />
                Mark ready for student review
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
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>
                {removing.code} leaves {name}'s draft and any lecture, tutorial or lab seats it holds are given back. You can add it again later if it
                is still eligible.
              </span>
            </div>
          </div>
          {removeError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not remove the course</b>
                <span>{removeError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row" style={{ gap: 12 }}>
            <button type="button" className="btn" onClick={() => setRemoving(null)} disabled={busy === 'remove'} data-autofocus>
              Cancel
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
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>
                {name} is notified and can see the schedule read-only, and can ask for slot changes before it is processed. You can't change courses
                or slots while it is Ready for Student Review.
              </span>
            </div>
          </div>
          {readyError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not mark it ready</b>
                <span>{readyError}</span>
                <span>Nothing was changed. The issues were checked again.</span>
              </div>
            </div>
          )}
          <div className="row" style={{ gap: 12 }}>
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy === 'ready'} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={markReady} disabled={busy === 'ready' || !canMark}>
              <i className="ic ic-check" aria-hidden="true" />
              {busy === 'ready' ? 'Marking…' : readyError ? 'Try again' : 'Mark ready'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
