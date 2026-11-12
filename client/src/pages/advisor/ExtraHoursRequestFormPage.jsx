import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import WithdrawExtraHoursModal from '../../components/requests/WithdrawExtraHoursModal.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { mandatoryCoursesApi } from '../../services/mandatoryCoursesApi.js';
import { offeringsApi } from '../../services/offeringsApi.js';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { EDITABLE, normalizeDraft, normalizeEligible } from '../../utils/draftSchedule.js';
import { normalizeMandatoryCourses } from '../../utils/mandatoryCourses.js';
import { ABOVE_ALLOWANCE, MAX_TOTAL_HOURS, RATES, WITHDRAWABLE, formatMoney, normalizeExtraHoursList } from '../../utils/extraHours.js';
import { formatDate } from '../../utils/formatDate.js';
import './ExtraHoursRequestFormPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const idOf = (value) => (value && typeof value === 'object' ? String(value._id ?? value.id ?? '') : value ? String(value) : '');

async function loadEverything(studentId, signal) {
  const options = { signal };
  const [student, summary, draftData, requests] = await Promise.all([
    studentsApi.detail(studentId, options),
    studentsApi.advisingSummary(studentId, options).catch((err) => {
      if (err.status === 400 || err.status === 404) return null;
      throw err;
    }),
    draftSchedulesApi.get(studentId, undefined, options).catch((err) => {
      if (err.status === 404) return null;
      throw err;
    }),
    extraHoursRequestsApi.list(options)
  ]);
  const draft = draftData ? normalizeDraft(draftData) : null;
  const waiting = normalizeExtraHoursList(requests).filter((request) => request.student?.id === String(studentId) && request.decision === 'Pending');
  let eligible = [];
  let mandatory = [];
  if (draft && EDITABLE.includes(draft.status) && draft.termId) {
    const [eligibleData, mandatoryData, offerings] = await Promise.all([
      draftSchedulesApi.eligible(studentId, draft.termId, options),
      mandatoryCoursesApi.get(studentId, options),
      offeringsApi.list(draft.termId, options)
    ]);
    const offered = new Set(
      (Array.isArray(offerings) ? offerings : [])
        .filter((offering) => offering.publicationStatus === 'Published')
        .map((offering) => idOf(offering.course))
    );
    eligible = normalizeEligible(eligibleData);
    mandatory = normalizeMandatoryCourses(mandatoryData).candidates.filter((course) => offered.has(course.id));
  }
  return { student, summary, draft, waiting, eligible, mandatory };
}

export default function ExtraHoursRequestFormPage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const myId = String(user?.id ?? user?._id ?? '');
  const navigate = useNavigate();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [picked, setPicked] = useState([]);
  const [fieldError, setFieldError] = useState('');
  const [serverError, setServerError] = useState('');
  const [sending, setSending] = useState(false);
  const [withdrawing, setWithdrawing] = useState(null);
  const summaryRef = useRef(null);
  const serverRef = useRef(null);
  const unsaved = useUnsavedChanges(picked, 'this request');
  const builderPath = `/advisor/students/${studentId}/builder`;

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    loadEverything(studentId, controller.signal)
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const data = view.data;
  const student = data?.student;
  const name = student?.fullName || 'This student';
  const first = name.split(' ')[0];
  const allowance = data?.summary?.allowance || null;
  const draft = data?.draft || null;
  const selected = draft?.hours ?? 0;
  const allowed = allowance?.allowedHours ?? null;
  const hardCap = Math.min(allowance?.maxWithExtraHours ?? MAX_TOTAL_HOURS, MAX_TOTAL_HOURS);
  const softCap = allowed !== null ? Math.min(allowed + ABOVE_ALLOWANCE, hardCap) : null;
  const remaining = allowed !== null ? Math.max(allowed - selected, 0) : 0;

  const candidates = useMemo(() => {
    if (!data || !draft) return [];
    const inDraft = new Set(draft.courses.map((course) => course.id));
    const repeated = data.mandatory
      .filter((course) => !inDraft.has(course.id))
      .map((course) => ({ id: course.id, code: course.code, name: course.name, hours: course.hours, costType: 'Repeated' }));
    const repeatedIds = new Set(repeated.map((course) => course.id));
    const fresh = data.eligible
      .filter((course) => !inDraft.has(course.id) && !repeatedIds.has(course.id))
      .map((course) => ({ id: course.id, code: course.code, name: course.name, hours: course.hours, costType: 'New' }));
    return [...repeated, ...fresh]
      .filter((course) => Number.isFinite(course.hours) && course.hours > remaining)
      .map((course) => ({ ...course, rate: RATES[course.costType], subtotal: RATES[course.costType] * course.hours }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [data, draft, remaining]);

  const chosen = candidates.filter((course) => picked.includes(course.id));
  const requestedHours = chosen.reduce((sum, course) => sum + course.hours, 0);
  const after = selected + requestedHours;
  const over = after > hardCap;
  const aboveSoft = softCap !== null && after > softCap && !over;
  const total = chosen.reduce((sum, course) => sum + course.subtotal, 0);

  const block = (() => {
    if (view.status !== 'ready') return null;
    if (student?.role !== 'AdvisingStudent') {
      return { icon: 'warn', title: `${name} isn't an advising student`, text: 'Extra hours are requested for advising students only.', to: '/advisor/students', label: 'Back to advising students' };
    }
    if (!myId || student?.assignedAdvisor?.id !== myId) {
      return {
        icon: 'lock',
        title: `Only ${first}'s advisor can request extra hours`,
        text: student?.assignedAdvisor?.fullName
          ? `${first} is assigned to ${student.assignedAdvisor.fullName}. You can view the record but not send requests for ${first}.`
          : `${first} has no assigned advisor yet, so no one can request extra hours for ${first}.`,
        to: '/advisor/students',
        label: 'Back to advising students'
      };
    }
    if (data.waiting.length > 0) {
      return {
        tone: 'info',
        icon: 'clock',
        title: `A request for ${first} is already waiting for the coordinator`,
        text: `Open it, or withdraw it to send a different one. ${first}'s schedule stays Pending Approval until the coordinator decides.`,
        to: '/advisor/plans',
        label: 'Back to Plans & requests',
        waiting: true
      };
    }
    if (!allowance || allowed === null) {
      return { icon: 'warn', title: `${first}'s allowance can't be calculated`, text: `${first}'s semester isn't recorded, so the extra-hours limits can't be worked out. Ask an administrator to fix the record.`, to: builderPath, label: 'Back to the schedule builder' };
    }
    if (allowance.onProbation || allowance.canIncrease === false) {
      return {
        icon: 'warn',
        title: `${first} can't receive extra hours`,
        text: `${first} is on probation, and probation students cannot receive extra hours. ${first}'s allowance is ${plural(allowed, 'hour', 'hours')}.`,
        to: builderPath,
        label: 'Back to the schedule builder'
      };
    }
    if (!draft || draft.status === 'Not Started') {
      return { icon: 'warn', title: `${first} has no draft schedule yet`, text: 'Open a draft first: extra hours are requested for courses that don\'t fit the draft.', to: builderPath, label: 'Open the schedule builder' };
    }
    if (!EDITABLE.includes(draft.status)) {
      return {
        icon: 'lock',
        title: `${first}'s schedule can't take a request now`,
        text: `It is ${draft.status}. Extra hours are requested while the schedule is a Draft or Reopened.`,
        to: builderPath,
        label: 'Back to the schedule builder'
      };
    }
    if (selected >= hardCap) {
      return { icon: 'warn', title: `${first} is already at the ${hardCap}-hour maximum`, text: `The draft has ${plural(selected, 'hour', 'hours')}, so no more hours can be requested.`, to: builderPath, label: 'Back to the schedule builder' };
    }
    if (candidates.length === 0) {
      return {
        tone: 'info',
        icon: 'check',
        title: 'No course needs extra hours',
        text: `Every course ${first} can take this term either is in the draft already or fits the remaining ${plural(remaining, 'hour', 'hours')}.`,
        to: builderPath,
        label: 'Back to the schedule builder'
      };
    }
    return null;
  })();

  const toggle = (id) => {
    setPicked((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
    setFieldError('');
    setServerError('');
  };

  const send = async (event) => {
    event.preventDefault();
    if (sending) return;
    setServerError('');
    const problem =
      chosen.length === 0
        ? 'Tick at least one course to request.'
        : over
          ? `${plural(after, 'hour', 'hours')} is over the ${hardCap}-hour maximum. Untick a course.`
          : '';
    setFieldError(problem);
    if (problem) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setSending(true);
    try {
      await extraHoursRequestsApi.create({
        student: studentId,
        academicTermId: draft.termId || undefined,
        courses: chosen.map((course) => ({ course: course.id, hours: course.hours }))
      });
      navigate('/advisor/plans', {
        state: { toast: `Sent to the coordinator. ${first}'s schedule is Pending Approval until they decide.` }
      });
    } catch (err) {
      setSending(false);
      setServerError(err.message);
      requestAnimationFrame(() => serverRef.current?.focus());
    }
  };

  const columns = [
    {
      key: 'pick',
      header: '',
      width: '56px',
      render: (course) => (
        <Checkbox
          id={`ehf-${course.id}`}
          checked={picked.includes(course.id)}
          onChange={() => toggle(course.id)}
          aria-label={`Request ${course.code}`}
          aria-describedby={fieldError ? 'ehf-courses-err' : undefined}
        />
      )
    },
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
    { key: 'hours', header: 'Hours', width: '80px', render: (course) => course.hours },
    { key: 'type', header: 'Cost type', width: '130px', render: (course) => course.costType },
    { key: 'rate', header: 'Price per hour', width: '150px', render: (course) => formatMoney(course.rate) },
    { key: 'subtotal', header: 'Subtotal', width: '150px', render: (course) => formatMoney(course.subtotal) }
  ];

  const pct = Math.min(100, Math.round((after / hardCap) * 100));
  const softPct = softCap !== null ? Math.min(100, (softCap / hardCap) * 100) : null;
  const allowedPct = allowed !== null ? Math.min(100, (allowed / hardCap) * 100) : null;

  return (
    <Shell
      path={['ADVISOR', 'ADVISING_STUDENTS', 'EXTRA_HOURS_REQUEST']}
      backTo={builderPath}
      onBack={(goBack) => unsaved.guard(() => (openedDirectly ? navigate(builderPath) : goBack()))}
      tip="Tick the courses to request. The bar shows the total against the limits."
      keybar={[
        { label: 'ROLE', value: 'Advisor' },
        { label: 'STUDENT', value: student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        { label: 'DRAFT', value: draft ? plural(selected, 'hour', 'hours') : '–' }
      ]}
    >
      <PageHead
        title="Request extra hours"
        subtitle={student ? `${[student.fullName, student.studentId].filter(Boolean).join(' · ')} · sent to the coordinator for a decision` : 'Sent to the coordinator for a decision.'}
      />

      {view.status === 'loading' && (
        <Window title="EXTRA_HOURS_REQUEST" icon="clock">
          <p className="px" role="status" style={{ margin: 0, fontSize: 13 }}>
            Checking the student's record
            <span className="cur" style={{ marginLeft: 8 }} />
          </p>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not check the student's record</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {block && (
        <div className={`alert ${block.tone || ''}`.trim()} role="status">
          <i className={`ic ic-${block.icon} lg`} aria-hidden="true" />
          <div className="col ehf-block">
            <b className="px">{block.title}</b>
            <span>{block.text}</span>
            {block.waiting && (
              <ul className="col ehf-waiting">
                {data.waiting.map((request) => (
                  <li key={request.id} className="row ehf-waiting-row">
                    <span className="row ehf-tags">
                      {request.courses.map((course) => (
                        <span key={course.key} className="tag">
                          {course.code}
                        </span>
                      ))}
                    </span>
                    <span>{plural(request.hours, 'hour', 'hours')}</span>
                    <span className="mut">sent {request.submittedAt ? formatDate(request.submittedAt) : '—'}</span>
                    <span className="sp" />
                    <Link className="btn sm" to={`/advisor/plans/extra-hours/${request.id}`}>
                      Open
                    </Link>
                    {WITHDRAWABLE(request) && (
                      <button type="button" className="btn sm dan" onClick={() => setWithdrawing(request)}>
                        <i className="ic ic-x" aria-hidden="true" />
                        Withdraw
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div>
              <Link className="btn" to={block.to}>
                <i className="ic ic-left" aria-hidden="true" />
                {block.label}
              </Link>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && !block && (
        <form className="col ehf-form" onSubmit={send} noValidate {...unsaved.formProps}>
          <ErrorSummary ref={summaryRef} fieldErrors={fieldError ? [{ id: 'ehf-courses', text: fieldError }] : []} />

          <div className="g2 ehf-grid">
            <Window title="ELIGIBILITY" icon="check" footer={
              <>
                <span>Checked from {first}'s record</span>
                <span className="sp" />
                <span className="mut">The server checks again when you send.</span>
              </>
            }>
              <ul className="col ehf-checks">
                <li className="ehf-check">
                  <span>
                    <span className="chip green">Passed</span>
                  </span>
                  <span className="col ehf-rule">
                    <span>Not on probation</span>
                    <span className="mut">{data.summary?.student?.academicStanding || 'Good standing'}.</span>
                  </span>
                </li>
                <li className="ehf-check">
                  <span>
                    <span className="chip">{allowed} h</span>
                  </span>
                  <span className="col ehf-rule">
                    <span>Standard allowance</span>
                    <span className="mut">Semester {allowance.semester}.</span>
                  </span>
                </li>
                <li className="ehf-check">
                  <span>
                    <span className="chip blue">{selected} h</span>
                  </span>
                  <span className="col ehf-rule">
                    <span>Already in the draft</span>
                    <span className="mut">{plural(remaining, 'hour', 'hours')} left in the allowance.</span>
                  </span>
                </li>
                <li className="ehf-check">
                  <span>
                    <span className="chip amber">Limit</span>
                  </span>
                  <span className="col ehf-rule">
                    <span>
                      {softCap} hours, or {hardCap} if graduating within one year
                    </span>
                    <span className="mut">
                      At most {ABOVE_ALLOWANCE} hours above the allowance unless {first} graduates within one year (accepted graduation plan); never more
                      than {hardCap}.
                    </span>
                  </span>
                </li>
              </ul>
            </Window>

            <Window title="HOURS_AFTER_REQUEST" icon="clock">
              <div className="col ehf-meter">
                <div className="row ehf-meter-head">
                  <b className="px">
                    {after} / {hardCap}
                  </b>
                  <span className="mut">hours with this request</span>
                </div>
                <div className="ehf-bar" role="img" aria-label={`${after} of ${hardCap} hours; allowance ${allowed}, limit ${softCap} unless graduating`}>
                  <i className={over ? 'over' : aboveSoft ? 'warn' : ''} style={{ width: `${pct}%` }} />
                  {allowedPct !== null && <b style={{ left: `${allowedPct}%` }} />}
                  {softPct !== null && softPct < 100 && <b style={{ left: `${softPct}%` }} />}
                </div>
                <div className="row ehf-keys">
                  <span>0</span>
                  <span>allowance {allowed}</span>
                  <span>
                    limit {softCap} · max {hardCap}
                  </span>
                </div>
                {over && (
                  <span className="msg-err" id="ehf-over">
                    <i className="ic ic-warn" aria-hidden="true" />
                    {plural(after, 'hour', 'hours')} is over the {hardCap}-hour maximum. Untick a course.
                  </span>
                )}
                {aboveSoft && (
                  <div className="alert warn">
                    <i className="ic ic-warn lg" aria-hidden="true" />
                    <span>
                      {after} hours is more than {allowed} + {ABOVE_ALLOWANCE}. It is only allowed if {first} graduates within one year; otherwise the
                      server refuses it.
                    </span>
                  </div>
                )}
              </div>
            </Window>
          </div>

          <Window
            title="COURSES_THAT_NEED_EXTRA_HOURS"
            icon="book"
            bodyClassName="win-b col ehf-courses"
            footer={
              <span>
                {plural(chosen.length, 'course', 'courses')} ticked · {plural(requestedHours, 'hour', 'hours')} · {plural(candidates.length, 'course needs', 'courses need')} extra
                hours
              </span>
            }
          >
            <span className="help">
              Courses {first} can take this term that don't fit the remaining {plural(remaining, 'hour', 'hours')}. Each is requested with its full credit
              hours.
            </span>
            <div id="ehf-courses" tabIndex={-1} className={fieldError ? 'ehf-err' : ''}>
              <DataTable label="Courses that need extra hours" className="ehf-table" columns={columns} rows={candidates} getRowKey={(course) => course.id} onRowPick={(course) => toggle(course.id)} />
              <div className="ehf-total">
                <span className="lbl">Estimated total</span>
                <b>{formatMoney(total)}</b>
              </div>
            </div>
            {fieldError && (
              <span className="msg-err" id="ehf-courses-err">
                <i className="ic ic-warn" aria-hidden="true" />
                {fieldError}
              </span>
            )}
            <span className="help">
              Repeated-course hours cost {formatMoney(RATES.Repeated)} each and new-course hours {formatMoney(RATES.New)} each. The coordinator confirms the
              itemized cost when approving.
            </span>
          </Window>

          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>
                The coordinator decides. Until then {first}'s schedule is Pending Approval and the builder is locked; you can withdraw the request from Plans
                &amp; requests before the decision. Approval doesn't activate the hours: {first} first pays or adds the amount to the next installment.
              </span>
            </div>
          </div>

          {serverError && (
            <div className="alert" role="alert" tabIndex={-1} ref={serverRef}>
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not send the request</b>
                <span>{serverError}</span>
                <span>Nothing was sent. Your ticks are kept, so you can try again.</span>
              </div>
            </div>
          )}

          <div className="row ehf-actions">
            <Link className="btn" to={builderPath} onClick={unsaved.guardLink(() => navigate(builderPath))}>
              Cancel
            </Link>
            <span className="sp" />
            <button type="submit" className="btn pri" disabled={sending || over}>
              <i className="ic ic-check" aria-hidden="true" />
              {sending ? 'Sending…' : serverError ? 'Try again' : 'Send request to the coordinator'}
            </button>
          </div>
        </form>
      )}

      {withdrawing && (
        <WithdrawExtraHoursModal
          request={withdrawing}
          onClose={() => setWithdrawing(null)}
          onRefused={() => setReloadKey((key) => key + 1)}
          onDone={() => {
            setWithdrawing(null);
            setReloadKey((key) => key + 1);
          }}
        />
      )}
      {unsaved.dialog}
    </Shell>
  );
}
