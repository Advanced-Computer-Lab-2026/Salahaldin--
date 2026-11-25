import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import Fold from '../../components/paper/Fold.jsx';
import IdCard, { initialsOf } from '../../components/paper/IdCard.jsx';
import StatusCell from '../../components/status/StatusCell.jsx';
import RecordTabs, { recordTo } from '../../components/RecordTabs.jsx';
import { useRecordSection } from '../../state/recordSection.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
import { mandatoryCoursesApi } from '../../services/mandatoryCoursesApi.js';
import { normalizeMandatoryCourses } from '../../utils/mandatoryCourses.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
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
  administrator: {
    path: ['ADMINISTRATOR', 'PEOPLE', 'ADVISING_DETAILS'],
    backTo: '/admin/people',
    showMandatory: false
  }
};

const courseCell = (course) => (
  <>
    <span className="nm">{course.code}</span>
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
  if (error.status === 403) return { title: 'You cannot open this student', text: cleanMessage(error.message), canRetry: false };
  return { title: 'Could not load this student', text: cleanMessage(error.message), canRetry: true };
}

export default function AdvisingDetailsPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const embedded = Boolean(useRecordSection());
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
        if (err.name !== 'AbortError') setProfile({ status: 'error', data: null, error: describeStudentError(err), code: err.status });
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
        if (err.name !== 'AbortError') setMandatory({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [studentId, mandatoryKey, showMandatory]);

  const student = profile.data;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isReady = profile.status === 'ready' && isAdvising;
  const isMine = roleKey === 'advisor' && Boolean(myId) && student?.assignedAdvisor?.id === myId;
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

  const first = student?.fullName?.split(' ')[0] || 'the student';
  const mandatorySummary = mandatoryReady
    ? courses.candidates.length === 0
      ? 'None'
      : [
          plural(courses.candidates.length, 'course', 'courses'),
          `${courses.hours} h`,
          pendingCount > 0 ? plural(pendingCount, 'removal request pending', 'removal requests pending') : null
        ]
          .filter(Boolean)
          .join(' · ')
    : mandatory.status === 'loading'
      ? 'Loading…'
      : 'Not loaded';
  const gpaText = Number.isFinite(student?.gpa) ? `GPA ${student.gpa.toFixed(2)}` : null;
  const majorText = [student?.major, student?.currentSemester].filter((x) => x != null && x !== '').join(' ');


  return (
    <Shell
      path={[...viewer.path.slice(0, -1), isReady ? student.fullName : 'STUDENT']}
      backTo={viewer.backTo}
      help={
        isAdvisor
          ? 'A mandatory course can only leave the list when a coordinator approves your removal request.'
          : showMandatory
            ? "Mandatory courses are selected before any other course in this student's schedule."
            : 'The allowance, schedule status and bachelor-project eligibility are calculated by the system.'
      }
    >
      <PageHead title={isReady ? student.fullName : 'Overview'} />
      <RecordTabs studentId={studentId} current="overview" isAdvising student={isReady ? student : null} failedStatus={profile.code} />

      {profile.status === 'loading' && (
        <div className="col details-state" role="status">
          <p className="px details-wait">
            Loading the student
            <span className="cur" />
          </p>
        </div>
      )}

      {profile.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col details-gap">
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
          <div className="col details-gap">
            <b className="px">Not an advising student</b>
            <span>{student.fullName} is a normal student. Advising details exist for advising students only.</span>
          </div>
        </div>
      )}

      {isReady && (
        <div className="col details-folds">
          {!embedded && (
            <Fold id="overview.student" level="h2" title="Student" summary={[student.fullName, majorText, gpaText].filter(Boolean).join(' · ')}>
              <div className="details-who">
                <IdCard
                  name={student.fullName}
                  initials={initialsOf(student.fullName)}
                  role="Student"
                  rows={[
                    ['ID', student.studentId || '—'],
                    ['Major', [student.major || 'No major yet', student.currentSemester != null ? `Semester ${student.currentSemester}` : null].filter(Boolean).join(' · ')],
                    ['Email', <span key="e" className="details-email">{student.gucEmail}</span>],
                    ['Advisor', student.assignedAdvisor ? `${student.assignedAdvisor.fullName}${isMine ? ' (you)' : ''}` : 'No advisor yet']
                  ]}
                />
                <div className="col details-gap">
                  <dl className="dl">
                    <dt>Account</dt>
                    <dd>
                      <span className="row wrap details-chips">
                        <span className="chip plain amber">Advising student</span>
                        <span className={`chip ${student.isActive ? 'green' : 'red'}`}>{student.isActive ? 'Active' : 'Deactivated'}</span>
                      </span>
                    </dd>
                    <dt>Faculty</dt>
                    <dd>{student.faculty || '—'}</dd>
                    <dt>Standing</dt>
                    <dd>
                      <span className={`chip ${student.academicStanding === 'Probation' ? 'red' : 'green'}`}>{student.academicStanding || '—'}</span>
                    </dd>
                    <dt>GPA</dt>
                    <dd>{Number.isFinite(student.gpa) ? student.gpa.toFixed(2) : '—'}</dd>
                    <dt>Completed</dt>
                    <dd>{Number.isFinite(student.completedHours) ? `${student.completedHours} credit hours` : '—'}</dd>
                    <dt>Term</dt>
                    <dd>{student.academicTerm || '—'}</dd>
                    <dt>Schedule</dt>
                    <dd>
                      <StatusCell student={student} viewer={{ id: myId, role: roleKey }} />
                    </dd>
                    <dt>Last update</dt>
                    <dd>{student.lastUpdate ? formatDateTime(student.lastUpdate) : 'No activity yet'}</dd>
                    {student.assignedAdvisor?.gucEmail && (
                      <>
                        <dt>Advisor email</dt>
                        <dd className="details-email">{student.assignedAdvisor.gucEmail}</dd>
                      </>
                    )}
                  </dl>
                  {viewer.assignTo && (
                    <div>
                      <Link className="btn sm" to={viewer.assignTo(student.id)}>
                        <i className="ic ic-user" aria-hidden="true" />
                        {student.assignedAdvisor ? 'Change advisor →' : 'Assign advisor →'}
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </Fold>
          )}

          <AdvisingSummary studentId={student.id} firstName={first} mine={isMine} />

          {showMandatory && (
            <Fold
              id="overview.mandatory"
              level="h2"
              title={mandatoryReady && courses.candidates.length > 0 ? `Mandatory-course candidates · ${courses.candidates.length}` : 'Mandatory-course candidates'}
              summary={mandatorySummary}
              right={
                isMine && mandatoryReady && courses.candidates.length > 0 ? (
                  <span className="row details-acts">
                    <Link className="btn sm" to={`${recordTo('advisor', student.id, 'schedule')}#builder`}>
                      Choose mandatory courses →
                    </Link>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={!canRequest}
                      aria-describedby={canRequest ? undefined : 'removal-why'}
                      aria-haspopup="dialog"
                      onClick={() => setRequesting(true)}
                    >
                      Request a removal…
                    </button>
                  </span>
                ) : undefined
              }
            >
              <div className="col details-mandatory">
                <p className="help details-note">
                  Failed and unattended courses are mandatory unless an approved removal applies.
                  {isAdvisor && " If one shouldn't be, request its removal and a coordinator decides."}
                </p>
                {isMine && mandatoryReady && !canRequest && courses.candidates.length > 0 && <ReasonBox id="removal-why">{requestHelp}</ReasonBox>}
                {isAdvisor && !isMine && mandatoryReady && courses.candidates.length > 0 && (
                  <ReasonBox>Only {first}'s assigned advisor can request a removal.</ReasonBox>
                )}

                {mandatory.status === 'loading' && (
                  <p className="px details-wait" role="status">
                    Loading mandatory courses
                    <span className="cur" />
                  </p>
                )}

                {mandatory.status === 'error' && (
                  <div className="alert" role="alert">
                    <i className="ic ic-warn lg" aria-hidden="true" />
                    <div className="col details-gap">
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
                  <DataTable
                    label="Mandatory-course candidates"
                    className="details-table"
                    columns={CANDIDATE_COLUMNS}
                    rows={courses.candidates}
                    getRowKey={(course) => course.key}
                    emptyTitle="No mandatory courses"
                    emptyMessage={`${first} has no failed or unattended course that still has to be passed.`}
                  />
                )}
              </div>
            </Fold>
          )}

          {showMandatory && mandatoryReady && (
            <Fold
              id="overview.removed"
              level="h2"
              title={courses.removals.length > 0 ? `Removed by an approved request · ${courses.removals.length}` : 'Removed by an approved request'}
              summary={courses.removals.length > 0 ? plural(courses.removals.length, 'course', 'courses') : 'None'}
              defaultOpen={courses.removals.length > 0}
            >
              <DataTable
                label="Courses removed by an approved request"
                className="details-table"
                columns={REMOVAL_COLUMNS}
                rows={courses.removals}
                getRowKey={(course) => course.key}
                emptyTitle="No approved removals"
                emptyMessage={`No course was taken off ${first}'s mandatory list.`}
              />
            </Fold>
          )}
        </div>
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
