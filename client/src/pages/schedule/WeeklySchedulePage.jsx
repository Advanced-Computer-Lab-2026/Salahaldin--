import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { schedulesApi } from '../../services/schedulesApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './WeeklySchedulePage.css';

// req 31: a student's current weekly schedule with course code, course name, and lecture, tutorial and lab
// times and locations. One page for every role (the backend decides what each role may see):
//   /student/schedule, /advising/schedule        the student's own schedule
//   /advisor/students/:studentId/schedule        Advisor
//   /coordinator/people/:studentId/schedule      Coordinator
//   /admin/people/:studentId/schedule            Administrator (read-only, like everyone here)

// Advising statuses the student cannot see yet (ScheduleViewService): incomplete or reopened drafts.
const HIDDEN_FROM_STUDENT = ['Not Started', 'Draft', 'Reopened'];

// Where staff come from, and go Back to.
const STAFF = {
  advisor: { segment: 'ADVISOR', detailsTo: (id) => `/advisor/students/${id}` },
  coordinator: { segment: 'COORDINATOR', detailsTo: (id) => `/coordinator/people/${id}` },
  administrator: { segment: 'ADMINISTRATOR', detailsTo: (id) => `/admin/people/${id}` }
};

const SLOT_COLUMNS = ['Lecture', 'Tutorial', 'Lab'];

function slotText(slot) {
  return `${slot.day.slice(0, 3)} ${slot.startTime}–${slot.endTime}`;
}

function SlotCell({ slots }) {
  if (!slots.length) return <span className="mut">—</span>;
  return (
    <span className="ws-slots">
      {slots.map((s) => (
        <span key={s.slotId}>
          {slotText(s)}
          <span className="sub">
            {s.type === 'Lecture' ? `Group ${s.groupNumber}` : `${s.type} ${s.groupNumber}`}
            {s.room ? ` · ${s.room}` : ' · Room not set'}
          </span>
        </span>
      ))}
    </span>
  );
}

function courseColumns(kind) {
  return [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(0,1.5fr)',
      render: (c) => (
        <>
          {c.course.courseCode}
          <span className="sub">{c.course.courseName}</span>
          {kind === 'advising' && c.isMandatory && <span className="chip amber plain ws-mandatory">Mandatory</span>}
        </>
      )
    },
    { key: 'hours', header: 'Hrs', width: '64px', render: (c) => c.course.creditHours ?? '—' },
    ...SLOT_COLUMNS.map((type) => ({
      key: type,
      header: type,
      width: 'minmax(0,1fr)',
      render: (c) => <SlotCell slots={c.slots.filter((s) => s.type === type)} />
    }))
  ];
}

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

function emptyMessage({ isSelf, kind }) {
  if (isSelf && kind === 'advising') {
    return {
      title: 'Not ready yet',
      text: 'Your advisor is still preparing your schedule. It appears here once it is marked Ready for Student Review.'
    };
  }
  if (isSelf) return { title: 'No schedule yet', text: 'You have no schedule for the current term yet. Check again later.' };
  return { title: 'No schedule yet', text: 'This student has no schedule for the current term yet.' };
}

export default function WeeklySchedulePage() {
  const { user } = useAuth();
  const { studentId: paramId } = useParams();
  const viewerKey = getRoleKey(user);
  const isSelf = !paramId;
  const studentId = paramId || user?.id;
  const staff = STAFF[viewerKey];

  // Staff need the student's role to know which schedule to ask for; a student already knows their own.
  const [student, setStudent] = useState({ status: isSelf ? 'ready' : 'loading', data: isSelf ? user : null, error: '' });
  const [schedule, setSchedule] = useState({ status: 'loading', data: null, error: '', notFound: false });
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

  const kind = student.data?.role === 'AdvisingStudent' ? 'advising' : 'normal';

  useEffect(() => {
    if (student.status !== 'ready' || !studentId) return undefined;
    const controller = new AbortController();
    setSchedule({ status: 'loading', data: null, error: '', notFound: false });
    schedulesApi
      .get(kind, studentId, { signal: controller.signal })
      .then((data) => setSchedule({ status: 'ready', data, error: '', notFound: false }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSchedule({ status: 'error', data: null, error: err.message, notFound: err.status === 404 });
      });
    return () => controller.abort();
  }, [student.status, kind, studentId, reloadKey]);

  const data = schedule.data;
  const termName = data ? `${data.academicTerm.season} ${data.academicTerm.year}` : '';
  const name = isSelf ? 'My schedule' : student.data?.fullName || 'Weekly schedule';
  const sessions = data ? toSessions(data.weekly) : [];
  const daysOff = data ? ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'].filter((d) => !(data.weekly[d] || []).length) : [];
  const hiddenFromStudent = kind === 'advising' && data && HIDDEN_FROM_STUDENT.includes(data.status);
  const failed = student.status === 'error' || (schedule.status === 'error' && !schedule.notFound);
  const empty = schedule.status === 'error' && schedule.notFound ? emptyMessage({ isSelf, kind }) : null;

  const path = isSelf
    ? [kind === 'advising' ? 'ADVISING_STUDENT' : 'STUDENT', 'MY_SCHEDULE']
    : [staff?.segment || 'STAFF', 'STUDENTS', 'WEEKLY_SCHEDULE'];

  return (
    <Shell
      path={path}
      backTo={isSelf ? (kind === 'advising' ? '/advising/overview' : '/') : staff?.detailsTo(paramId)}
      tip={
        isSelf
          ? 'Blue blocks are lectures, amber are tutorials and green are labs. Each block shows the room.'
          : 'This is a read-only view of the student’s schedule.'
      }
      keybar={[
        { label: 'TERM', value: termName || '–' },
        { label: 'STATUS', value: data?.status || '–' },
        { label: 'HOURS', value: data ? `${data.totalCreditHours} credit hours` : '–' }
      ]}
    >
      <PageHead
        title={isSelf ? 'My schedule' : 'Weekly schedule'}
        subtitle={
          isSelf
            ? `Your weekly classes${termName ? ` for ${termName}` : ''}, with times and rooms.`
            : [name, student.data?.studentId, termName].filter(Boolean).join(' · ')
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

      {!failed && (student.status === 'loading' || schedule.status === 'loading') && (
        <Window title="Weekly schedule" icon="cal">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {empty && (
        <Window title="Weekly schedule" icon="cal">
          <div className="empty">
            <b className="px">{empty.title}</b>
            <br />
            {empty.text}
          </div>
        </Window>
      )}

      {schedule.status === 'ready' && data && (
        <>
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
              <small>{data.groupNumber != null ? `Study group ${data.groupNumber}` : termName}</small>
            </div>
            <div className="kpi">
              <span>Credit hours</span>
              <b>{data.totalCreditHours}</b>
              <small>This term</small>
            </div>
            <div className="kpi">
              <span>Classes a week</span>
              <b>{sessions.length}</b>
              <small>{daysOff.length ? `Day off: ${daysOff.join(', ')}` : 'No day off'}</small>
            </div>
          </div>

          {isSelf && kind === 'advising' && !data.isFinal && (
            <div className="alert info" role="status">
              <i className="ic ic-cal lg" aria-hidden="true" />
              <div>This is your completed draft for review. It becomes final once your advisor processes it.</div>
            </div>
          )}
          {!isSelf && hiddenFromStudent && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div>
                Status <b>{data.status}</b>: the student cannot see this schedule yet. They will once it is marked Ready for
                Student Review.
              </div>
            </div>
          )}

          <Window title={`Week · ${termName}`} icon="cal">
            {sessions.length ? (
              <WeeklyCalendar label={`${name}, ${termName}`} sessions={sessions} />
            ) : (
              <div className="empty">
                <b className="px">No classes yet</b>
                <br />
                No lecture, tutorial or lab is assigned on this schedule yet.
              </div>
            )}
          </Window>

          <Window
            title="Courses"
            icon="book"
            bodyClassName="win-b col"
            footer={<span className="mut">{`${data.courses.length} ${data.courses.length === 1 ? 'course' : 'courses'} · ${data.totalCreditHours} credit hours`}</span>}
          >
            <DataTable
              label="Courses on this schedule"
              className="ws-table"
              columns={courseColumns(kind)}
              rows={data.courses}
              getRowKey={(c) => c.course._id}
              emptyTitle="No courses"
              emptyMessage="This schedule has no courses yet."
            />
          </Window>
        </>
      )}
    </Shell>
  );
}
