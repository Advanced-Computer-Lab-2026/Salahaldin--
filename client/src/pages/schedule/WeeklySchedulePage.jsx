import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import RegisteredCourses from '../../components/schedule/RegisteredCourses.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { schedulesApi } from '../../services/schedulesApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { DAYS, termLabel } from '../../utils/offerings.js';

// "My schedule": one page for req 31-33, all served by the same endpoint.
//   req 31: the weekly schedule with course code, course name, and lecture, tutorial and lab times and rooms.
//   req 32 + 33 (RegisteredCourses): the registered courses with the credit-hour total; a course opens its
//   lecture, tutorial and lab details.
// Every role uses this page; the backend (ScheduleViewService) decides what each may see:
//   /student/schedule, /advising/schedule        the student's own schedule
//   /advisor/students/:studentId/schedule        Advisor
//   /coordinator/people/:studentId/schedule      Coordinator
//   /admin/people/:studentId/schedule            Administrator (read-only, like everyone here)

// Advising statuses the student cannot see yet (ScheduleViewService): incomplete or reopened drafts.
const HIDDEN_FROM_STUDENT = ['Not Started', 'Draft', 'Reopened'];

// Path bar and Back for staff, matching their other student pages.
const STAFF = {
  advisor: { path: ['ADVISOR', 'ADVISING_STUDENTS'], detailsTo: (id) => `/advisor/students/${id}` },
  coordinator: { path: ['COORDINATOR', 'PEOPLE'], detailsTo: (id) => `/coordinator/people/${id}` },
  administrator: { path: ['ADMINISTRATOR', 'PEOPLE'], detailsTo: (id) => `/admin/people/${id}` }
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// One entry per class, in the shape WeeklyCalendar expects.
function toSessions(weekly) {
  return Object.values(weekly || {})
    .flat()
    .map((s) => ({
      key: `${s.slotId}-${s.courseCode}`,
      type: s.type,
      code: s.courseCode,
      room: s.room,
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
      groupNumber: s.groupNumber
    }));
}

function emptyMessage({ isSelf, isAdvising }) {
  if (isSelf && isAdvising) {
    return 'Your schedule for this term is not ready for you yet. You will see it here once your advisor marks it Ready for Student Review.';
  }
  if (isSelf) return 'You have no schedule for this term yet. It shows here once the Coordinator assigns you to a study group.';
  return 'This student has no schedule for the current term yet.';
}

export default function WeeklySchedulePage() {
  const { user } = useAuth();
  const { studentId: paramId } = useParams();
  const isSelf = !paramId;
  const studentId = paramId || user?.id;
  const staff = STAFF[getRoleKey(user)];

  // Staff need the student's role to know which schedule to ask for; a student already knows their own.
  const [student, setStudent] = useState({ status: isSelf ? 'ready' : 'loading', data: isSelf ? user : null, error: '' });
  const [schedule, setSchedule] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (isSelf) return undefined;
    const controller = new AbortController();
    setStudent({ status: 'loading', data: null, error: '' });
    studentsApi
      .detail(paramId, { signal: controller.signal })
      .then((data) => setStudent({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setStudent({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [isSelf, paramId, reloadKey]);

  const isAdvising = student.data?.role === 'AdvisingStudent';

  useEffect(() => {
    if (student.status !== 'ready' || !studentId) return undefined;
    const controller = new AbortController();
    setSchedule({ status: 'loading', data: null, error: '' });
    (isAdvising ? schedulesApi.advising : schedulesApi.normal)(studentId, undefined, { signal: controller.signal })
      .then((data) => setSchedule({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 404 means there is no schedule this viewer may see yet; that is not an error.
        setSchedule({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [student.status, isAdvising, studentId, reloadKey]);

  const data = schedule.data;
  const term = data ? termLabel(data.academicTerm) : '';
  const name = isSelf ? 'My schedule' : student.data?.fullName || 'Weekly schedule';
  const sessions = data ? toSessions(data.weekly) : [];
  const daysOff = data ? DAYS.filter((d) => !(data.weekly[d] || []).length) : [];
  const mandatory = data ? data.courses.filter((c) => c.isMandatory === true).length : 0;
  const failed = student.status === 'error' || schedule.status === 'error';
  const loading = !failed && (student.status === 'loading' || schedule.status === 'loading');

  const path = isSelf ? [isAdvising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'MY_SCHEDULE'] : [...(staff?.path || ['STAFF']), 'WEEKLY_SCHEDULE'];

  return (
    <Shell
      path={path}
      // /student/schedule is the normal student's home page (first menu item), so it has no Back.
      showBack={!isSelf || isAdvising}
      backTo={isSelf ? '/advising/overview' : staff?.detailsTo(paramId)}
      tip={
        isSelf
          ? 'Blue blocks are lectures, amber are tutorials and green are labs. Select a course below to see its details.'
          : 'This is a read-only view of the student’s schedule. Select a course to see its details.'
      }
      keybar={[
        { label: 'TERM', value: term || '–' },
        { label: 'COURSES', value: data ? `${data.courses.length}` : '–' },
        { label: 'CREDIT HOURS', value: data ? `${data.totalCreditHours}` : '–' }
      ]}
    >
      <PageHead
        title={isSelf ? 'My schedule' : 'Weekly schedule'}
        subtitle={
          isSelf
            ? data
              ? `${term}${!isAdvising && data.groupNumber != null ? ` · Group ${data.groupNumber}` : ''}`
              : 'Your weekly classes and registered courses this term.'
            : [name, student.data?.studentId, term].filter(Boolean).join(' · ')
        }
        actions={
          !isSelf &&
          student.status === 'ready' && (
            <Link className="btn" to={staff.detailsTo(paramId)}>
              <i className="ic ic-user" aria-hidden="true" />
              Student details
            </Link>
          )
        }
      />

      {failed && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the schedule</b>
            <span>{student.error || schedule.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <Window title="Weekly schedule" icon="cal">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {schedule.status === 'none' && (
        <Window title="Weekly schedule" icon="cal">
          <div className="empty">
            <b className="px">{isSelf && isAdvising ? 'Not ready yet' : 'No schedule yet'}</b>
            <br />
            {emptyMessage({ isSelf, isAdvising })}
          </div>
          {isSelf && isAdvising && (
            <div style={{ marginTop: 12 }}>
              <Link className="btn" to="/advising/overview">
                See my schedule status
              </Link>
            </div>
          )}
        </Window>
      )}

      {schedule.status === 'ready' && data && (
        <>
          {isSelf && isAdvising && data.status && (
            <div className={`alert ${data.isFinal ? 'ok' : 'info'}`} role="status">
              <i className={`ic ic-${data.isFinal ? 'check' : 'clock'} lg`} aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <span>
                  Status: <span className={statusChipClass(data.status)}>{data.status}</span>
                </span>
                <span>
                  {data.isFinal
                    ? 'Your schedule is processed and final.'
                    : 'This is your completed draft. It becomes final once your advisor processes it.'}
                </span>
              </div>
            </div>
          )}
          {!isSelf && isAdvising && HIDDEN_FROM_STUDENT.includes(data.status) && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                Status <b>{data.status}</b>: the student cannot see this schedule yet. They will once it is marked Ready for
                Student Review.
              </div>
            </div>
          )}

          <div className="g4">
            <div className="kpi">
              <span>Status</span>
              <span className={statusChipClass(data.status)} style={{ alignSelf: 'flex-start' }}>
                {data.status}
              </span>
              <small>{data.isFinal ? 'Final schedule' : 'Not final yet'}</small>
            </div>
            <div className="kpi">
              <span>Courses</span>
              <b>{data.courses.length}</b>
              <small>
                {isAdvising
                  ? plural(mandatory, 'mandatory course', 'mandatory courses')
                  : data.groupNumber != null
                    ? `Study group ${data.groupNumber}`
                    : term}
              </small>
            </div>
            <div className="kpi">
              <span>Credit hours</span>
              <b>{data.totalCreditHours}</b>
              <small>Registered this term</small>
            </div>
            <div className="kpi">
              <span>Classes a week</span>
              <b>{sessions.length}</b>
              <small>{daysOff.length ? `Day off: ${daysOff.join(', ')}` : 'No day off'}</small>
            </div>
          </div>

          <Window title={`Week · ${term}`} icon="cal">
            {sessions.length ? (
              <WeeklyCalendar label={`${name}, ${term}`} sessions={sessions} />
            ) : (
              <div className="empty">
                <b className="px">No classes yet</b>
                <br />
                No lecture, tutorial or lab is assigned on this schedule yet.
              </div>
            )}
          </Window>

          <RegisteredCourses schedule={data} isAdvising={isAdvising} />
        </>
      )}
    </Shell>
  );
}
