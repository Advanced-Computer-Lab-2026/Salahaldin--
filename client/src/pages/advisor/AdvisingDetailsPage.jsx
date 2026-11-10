import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { BLOCKER_TONES, splitBlockingStep } from '../../config/advisingWorkflow.js';
import { studentsApi } from '../../services/studentsApi.js';
import { mandatoryCoursesApi } from '../../services/mandatoryCoursesApi.js';
import { normalizeMandatoryCourses } from '../../utils/mandatoryCourses.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import RemovalRequestModal from './RemovalRequestModal.jsx';
import AdvisingSummary from './AdvisingSummary.jsx';
import './AdvisingDetailsPage.css';

const VIEWERS = {
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'ADVISING_DETAILS'],
    backTo: '/advisor/students'
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'ADVISING_DETAILS'],
    backTo: '/coordinator/people',
    assignTo: (id) => `/coordinator/people/${id}/advisor`
  },
  // req 59: the Administrator sees the advising summary and the student's details, read only.
  administrator: {
    path: ['ADMINISTRATOR', 'PEOPLE', 'ADVISING_DETAILS'],
    backTo: '/admin/people',
    showMandatory: false
  }
};

const courseCell = (course) => (
  <>
    <b style={{ fontWeight: 400 }}>{course.code}</b>
    <span className="sub">{course.name}</span>
  </>
);

const hoursCell = (course) => course.hours ?? '—';

const CANDIDATE_COLUMNS = [
  { key: 'course', header: 'Course', width: '300px', render: courseCell },
  { key: 'hours', header: 'Hours', width: '90px', render: hoursCell },
  {
    key: 'reasons',
    header: 'Why it is mandatory',
    width: '250px',
    render: (course) => (
      <span className="col details-why">
        <span className="row details-reasons">
          {course.reasons.map((reason) => (
            <span key={reason.text} className={`chip ${reason.tone}`}>
              {reason.text}
            </span>
          ))}
        </span>
        {course.pending && (
          <>
            <span className="chip plain amber">Removal pending</span>
            {course.pendingOn && <span className="sub mut">Requested {formatDate(course.pendingOn)}</span>}
          </>
        )}
      </span>
    )
  },
  {
    key: 'attempts',
    header: 'Attempts',
    width: 'minmax(0, 1fr)',
    render: (course) => (
      <span className="col details-attempts">
        {course.attempts.map((attempt) => (
          <span key={attempt.key} className="details-attempt">
            <b>{attempt.grade}</b>
            <span>{attempt.term}</span>
          </span>
        ))}
      </span>
    )
  },
  {
    key: 'seasons',
    header: 'Offered in',
    width: '190px',
    render: (course) =>
      course.seasons.length > 0 ? (
        <span className="row details-seasons">
          {course.seasons.map((season) => (
            <span key={season} className="tag">
              {season}
            </span>
          ))}
        </span>
      ) : (
        <span className="mut">Not set</span>
      )
  }
];

const REMOVAL_COLUMNS = [
  { key: 'course', header: 'Course', width: '300px', render: courseCell },
  { key: 'hours', header: 'Hours', width: '90px', render: hoursCell },
  { key: 'decision', header: 'Decision', width: '210px', render: () => <span className="chip green">Removal approved</span> },
  {
    key: 'approvedOn',
    header: 'Approved on',
    width: '150px',
    render: (course) => (course.approvedOn ? formatDate(course.approvedOn) : '—')
  },
  {
    key: 'note',
    header: "Coordinator's note",
    width: 'minmax(0, 1fr)',
    render: (course) => course.note || <span className="mut">No note</span>
  }
];

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function describeStudentError(error) {
  if (error.status === 404 || error.status === 400) {
    return {
      title: 'Student not found',
      text: 'This student does not exist. Go back and pick a student from the list.',
      canRetry: false
    };
  }
  if (error.status === 403) return { title: 'You cannot open this student', text: error.message, canRetry: false };
  return { title: 'Could not load this student', text: error.message, canRetry: true };
}

export default function AdvisingDetailsPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;
  const myId = user?.id ?? user?._id;

  const [profile, setProfile] = useState({ status: 'loading', data: null, error: null });
  const [profileKey, setProfileKey] = useState(0);
  const [mandatory, setMandatory] = useState({ status: 'loading', data: null, error: '' });
  const [mandatoryKey, setMandatoryKey] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [sentNow, setSentNow] = useState({});
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setProfile({ status: 'loading', data: null, error: null });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setProfile({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setProfile({ status: 'error', data: null, error: describeStudentError(err) });
      });
    return () => controller.abort();
  }, [studentId, profileKey]);

  const showMandatory = viewer.showMandatory !== false;

  useEffect(() => {
    if (!showMandatory) return undefined;
    const controller = new AbortController();
    setMandatory({ status: 'loading', data: null, error: '' });
    mandatoryCoursesApi
      .get(studentId, { signal: controller.signal })
      .then((data) => setMandatory({ status: 'ready', data: normalizeMandatoryCourses(data), error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setMandatory({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, mandatoryKey, showMandatory]);

  const student = profile.data;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isReady = profile.status === 'ready' && isAdvising;
  const isMine = roleKey === 'advisor' && Boolean(myId) && student?.assignedAdvisor?.id === myId;
  const step = useMemo(() => splitBlockingStep(student?.blockingStep), [student?.blockingStep]);
  const isAdvisor = roleKey === 'advisor';
  const mandatoryReady = mandatory.status === 'ready';
  const courses = useMemo(() => {
    if (!mandatory.data) return null;
    const pending = { ...mandatory.data.pending, ...sentNow };
    return {
      ...mandatory.data,
      pending,
      candidates: mandatory.data.candidates.map((course) => ({
        ...course,
        pending: course.id in pending,
        pendingOn: pending[course.id] || null
      }))
    };
  }, [mandatory.data, sentNow]);
  const pendingCount = courses ? courses.candidates.filter((course) => course.pending).length : 0;
  const hasOpenCourse = Boolean(courses) && courses.candidates.some((course) => !course.pending);
  const canRequest = isMine && hasOpenCourse;
  const requestHelp = !isMine
    ? `Only ${student?.fullName?.split(' ')[0] || 'this student'}'s assigned advisor can request a removal.`
    : !hasOpenCourse
      ? 'Every mandatory course already has a pending request.'
      : '';

  const removalSent = (course, created) => {
    setRequesting(false);
    setSentNow((current) => ({ ...current, [course.id]: created?.createdAt || new Date().toISOString() }));
    setToast(`Removal request for ${course.code} was sent. It stays mandatory until a coordinator approves it.`);
  };

  const mandatorySummary = mandatoryReady
    ? `${plural(courses.candidates.length, 'mandatory course', 'mandatory courses')} · ${courses.hours} credit hours`
    : mandatory.status === 'loading'
      ? 'Loading…'
      : 'Not loaded';

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly ? viewer.backTo : undefined}
      tip={
        isAdvisor
          ? 'A mandatory course can only leave the list when a coordinator approves your removal request.'
          : showMandatory
            ? "Mandatory courses are selected before any other course in this student's schedule."
            : 'The allowance, schedule status and bachelor-project eligibility are calculated by the system.'
      }
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] },
        { label: 'STUDENT', value: isReady ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        showMandatory
          ? {
              label: 'MANDATORY',
              value: isReady && mandatoryReady ? `${plural(courses.candidates.length, 'course', 'courses')} · ${courses.hours} hours` : '–'
            }
          : { label: 'SEMESTER', value: isReady ? `${student.currentSemester ?? '–'}` : '–' }
      ]}
    >
      <PageHead
        title={isReady ? student.fullName : 'Advising details'}
        subtitle={
          isReady
            ? [student.studentId, student.gucEmail].filter(Boolean).join(' · ')
            : 'Academic and advising information of an advising student.'
        }
      />
      {isReady && <StudentRecordTabs studentId={student.id} current="advising" isAdvising />}
      
      {profile.status === 'loading' && (
        <Window title="ADVISING_DETAILS.DB" icon="user">
          <div className="col details-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading advising details
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {profile.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">{profile.error.title}</b>
            <span>{profile.error.text}</span>
            {profile.error.canRetry && (
              <div>
                <button type="button" className="btn sm" onClick={() => setProfileKey((key) => key + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {profile.status === 'ready' && !isAdvising && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Not an advising student</b>
            <span>{student.fullName} is a normal student. Advising details exist for advising students only.</span>
          </div>
        </div>
      )}

      {isReady && (
        <>
          <div className="row wrap details-chips">
            <span className="chip plain amber">Advising student</span>
            <span className={`chip ${student.isActive ? 'green' : 'red'}`}>{student.isActive ? 'Active' : 'Deactivated'}</span>
            {isMine && <span className="chip ink">Your student</span>}
          </div>

          <AdvisingSummary studentId={student.id} />

          <div className="g2">
            <Window title="Profile" icon="user">
              <dl className="dl">
                <dt>Student ID</dt>
                <dd>{student.studentId || '—'}</dd>
                <dt>GUC email</dt>
                <dd className="details-email">{student.gucEmail}</dd>
                <dt>Faculty</dt>
                <dd>{student.faculty || '—'}</dd>
                <dt>Major</dt>
                <dd>{student.major || '—'}</dd>
                <dt>Semester</dt>
                <dd>{student.currentSemester ?? '—'}</dd>
                <dt>Standing</dt>
                <dd>
                  <span className={`chip ${student.academicStanding === 'Probation' ? 'red' : 'green'}`}>
                    {student.academicStanding || '—'}
                  </span>
                </dd>
                <dt>GPA</dt>
                <dd>{Number.isFinite(student.gpa) ? student.gpa.toFixed(2) : '—'}</dd>
                <dt>Completed</dt>
                <dd>{Number.isFinite(student.completedHours) ? `${student.completedHours} credit hours` : '—'}</dd>
              </dl>
            </Window>

            <Window title="Scheduling workflow" icon="cal">
              <dl className="dl">
                <dt>Term</dt>
                <dd>{student.academicTerm || '—'}</dd>
                <dt>Status</dt>
                <dd>
                  <span className={statusChipClass(student.workflowStatus)}>{student.workflowStatus}</span>
                </dd>
                <dt>Blocking step</dt>
                <dd>
                  <span className="row details-block">
                    {step.who && <span className={`chip plain ${BLOCKER_TONES[step.who]}`}>{step.who}</span>}
                    <span className={`details-step ${step.who ? '' : 'mut'}`}>{step.action}</span>
                  </span>
                </dd>
                <dt>Last update</dt>
                <dd>{student.lastUpdate ? formatDateTime(student.lastUpdate) : 'No activity yet'}</dd>
                <dt>Advisor</dt>
                <dd>
                  <div className="row wrap details-advisor">
                    <span>
                      {student.assignedAdvisor ? (
                        <>
                          {student.assignedAdvisor.fullName}
                          <span className="sub mut details-email" style={{ display: 'block' }}>
                            {student.assignedAdvisor.gucEmail}
                          </span>
                        </>
                      ) : (
                        'No advisor assigned yet'
                      )}
                    </span>
                    {viewer.assignTo && (
                      <Link className="btn sm" to={viewer.assignTo(student.id)}>
                        <i className="ic ic-user" aria-hidden="true" />
                        {student.assignedAdvisor ? 'Change advisor' : 'Assign advisor'}
                      </Link>
                    )}
                  </div>
                </dd>
              </dl>
            </Window>
          </div>

          {showMandatory && (
            <Window
              title="MANDATORY_COURSES.DB"
              icon="warn"
              bodyClassName="win-b col details-mandatory"
              footer={
                <>
                  <span aria-live="polite">{mandatorySummary}</span>
                  <span className="sp" />
                  {mandatoryReady && (
                    <span className="mut">
                      {pendingCount > 0 && `${plural(pendingCount, 'removal request', 'removal requests')} pending · `}
                      {plural(courses.removals.length, 'approved removal', 'approved removals')}
                    </span>
                  )}
                </>
              }
            >
              <div className="alert info">
                <i className="ic ic-book lg" aria-hidden="true" />
                <span>
                  Failed and unattended courses are mandatory unless an approved removal applies.
                  {isAdvisor && " If one shouldn't be, request its removal and a coordinator decides."}
                </span>
              </div>

              {mandatory.status === 'loading' && (
                <div className="col details-state" role="status">
                  <p className="px" style={{ margin: 0, fontSize: 13 }}>
                    Loading mandatory courses
                    <span className="cur" style={{ marginLeft: 8 }} />
                  </p>
                </div>
              )}

              {mandatory.status === 'error' && (
                <div className="alert" role="alert">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <div className="col" style={{ gap: 8 }}>
                    <b className="px">Could not load the mandatory courses</b>
                    <span>{mandatory.error} The student's details above are still correct.</span>
                    <div>
                      <button type="button" className="btn sm" onClick={() => setMandatoryKey((key) => key + 1)}>
                        <i className="ic ic-clock" aria-hidden="true" />
                        Try again
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {mandatoryReady && (
                <>
                  <div className="col details-section">
                    <div className="row details-head">
                      <span className="lbl">
                        Mandatory-course candidates
                        <b>{courses.candidates.length}</b>
                      </span>
                      <span className="sp" />
                      {isAdvisor && !isMine && courses.candidates.length > 0 && (
                        <span className="help">Only this student's assigned advisor can request a removal.</span>
                      )}
                      {isMine && courses.candidates.length > 0 && (
                        <>
                          {requestHelp && <span className="help">{requestHelp}</span>}
                          <button type="button" className="btn sm" disabled={!canRequest} onClick={() => setRequesting(true)}>
                            <i className="ic ic-x" aria-hidden="true" />
                            Request a removal
                          </button>
                        </>
                      )}
                    </div>
                    <DataTable
                      label="Mandatory-course candidates"
                      className="details-table"
                      columns={CANDIDATE_COLUMNS}
                      rows={courses.candidates}
                      getRowKey={(course) => course.key}
                      emptyTitle="No mandatory courses"
                      emptyMessage="This student has no failed or unattended course that still has to be passed."
                    />
                  </div>

                  <div className="col details-section">
                    <span className="lbl">
                      Removed by an approved request
                      <b>{courses.removals.length}</b>
                    </span>
                    <DataTable
                      label="Courses removed by an approved request"
                      className="details-table"
                      columns={REMOVAL_COLUMNS}
                      rows={courses.removals}
                      getRowKey={(course) => course.key}
                      emptyTitle="No approved removals"
                      emptyMessage="No course was taken off this student's mandatory list."
                    />
                  </div>
                </>
              )}
            </Window>
          )}
        </>
      )}

      {requesting && isReady && courses && (
        <RemovalRequestModal
          student={student}
          candidates={courses.candidates}
          failedCount={courses.failedCount}
          onClose={() => setRequesting(false)}
          onSent={removalSent}
        />
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}