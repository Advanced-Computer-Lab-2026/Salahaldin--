import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { DAYS, SLOT_STYLE, SLOT_TYPES, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { deadlineState } from '../../utils/preferences.js';
import { formatDate } from '../../utils/formatDate.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import SlotChangeModal from './SlotChangeModal.jsx';
import { STAFF, useStudentSchedule } from './useStudentSchedule.js';
import '../../components/schedule/RegisteredCourses.css';

// req 33: one registered course's page, opened from the registered courses on the My schedule page
// (WeeklySchedulePage): the student's lecture group, tutorial and lab for it, with each session's day, time and room.
// Its path is the schedule page's path + /courses/:courseId, for every role that sees that page:
//   /student/schedule/courses/:courseId, /advising/schedule/courses/:courseId,
//   /advisor/students/:studentId/schedule/courses/:courseId, /coordinator/people/... and /admin/people/... alike.
// Back returns to the schedule with this course highlighted (?course=<id>, see RegisteredCourses).
// req 40: on their own completed schedule, an Advising Student can request a change to one lecture, tutorial or lab
// (SlotChangeModal) while the schedule is Ready for Student Review and before the term's advising deadline.

// Schedule statuses during which the student may request a slot change (the server's REVIEW_STATUSES).
const REVIEW_STATUSES = ['Ready for Student Review', 'Change Request Pending'];

// "Group 1" for a lecture (its lecture group), "Tutorial 23" / "Lab 23" otherwise.
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);

const SESSION_COLUMNS = [
  {
    key: 'type',
    header: 'Type',
    width: '150px',
    render: (s) => <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`.trim()}>{s.type}</span>
  },
  { key: 'group', header: 'Group', width: 'minmax(0,1fr)', render: (s) => sessionGroup(s) },
  { key: 'day', header: 'Day', width: 'minmax(0,1fr)', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '150px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'room', header: 'Room', width: 'minmax(0,1fr)', render: (s) => s.room || '—' }
];

export default function RegisteredCoursePage() {
  const { user } = useAuth();
  const { studentId: paramId, courseId } = useParams();
  const location = useLocation();
  const { isSelf, student, schedule, isAdvising, failed, loading, error, reload } = useStudentSchedule(paramId);
  const staff = STAFF[getRoleKey(user)];

  const schedulePath = location.pathname.replace(/\/courses\/[^/]+\/?$/, '');
  const backTo = `${schedulePath}?course=${encodeURIComponent(courseId)}`;

  // req 40: the term's advising deadline and the slots that already have a Pending request (one per slot at a time).
  const reviewing = isSelf && isAdvising && schedule.status === 'ready' && REVIEW_STATUSES.includes(schedule.data?.status);
  const termId = schedule.data?.academicTerm?._id;
  const [requests, setRequests] = useState({ status: 'idle', term: null, pending: new Set(), error: '' });
  const [requestKey, setRequestKey] = useState(0);
  const [changing, setChanging] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    if (!reviewing || !termId) {
      setRequests({ status: 'idle', term: null, pending: new Set(), error: '' });
      return undefined;
    }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setRequests((prev) => ({ ...prev, status: 'loading', error: '' }));
    Promise.all([academicTermsApi.list(options), slotChangeRequestsApi.mine({ status: 'Pending', academicTermId: termId }, options)])
      .then(([terms, mine]) =>
        setRequests({
          status: 'ready',
          term: (terms || []).find((t) => t._id === termId) || null,
          pending: new Set((mine?.requests || []).map((r) => String(r.currentSlot?.slotId))),
          error: ''
        })
      )
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setRequests({ status: 'error', term: null, pending: new Set(), error: err.message });
      });
    return () => controller.abort();
  }, [reviewing, termId, requestKey]);

  const deadline = requests.status === 'ready' ? deadlineState(requests.term) : null;
  const deadlineText = requests.term?.advisingDeadline ? formatDate(requests.term.advisingDeadline) : '';
  const canRequest = reviewing && deadline === 'open';

  const requestSent = (request) => {
    const slot = changing;
    setChanging(null);
    setRequests((prev) => ({ ...prev, pending: new Set([...prev.pending, String(slot.slotId)]) }));
    setToast(
      `Your request to change ${request?.course?.courseCode || 'this course'} ${slot.type === 'Lecture' ? `lecture group ${slot.groupNumber}` : sessionGroup(slot).toLowerCase()} was sent. Your advisor or the coordinator will answer it.`
    );
  };

  // The last column of the student's own sessions: request a change, or the request that is already waiting.
  const changeColumn = {
    key: 'change',
    header: 'Change',
    width: '220px',
    render: (s) =>
      requests.pending.has(String(s.slotId)) ? (
        <span className="chip amber">Change requested</span>
      ) : canRequest ? (
        <button
          type="button"
          className="btn sm"
          onClick={() => setChanging(s)}
          aria-label={`Request a change to your ${course?.courseCode || ''} ${s.type.toLowerCase()} ${s.groupNumber}`.replace(/\s+/g, ' ')}
        >
          Request a change
        </button>
      ) : (
        <span className="mut">—</span>
      )
  };

  // A new page starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [courseId]);

  const data = schedule.data;
  const term = data ? termLabel(data.academicTerm) : '';
  const entry = data?.courses.find((c) => String(c.course?._id) === courseId) || null;
  const course = entry?.course;
  const sessions = [...(entry?.slots || [])].sort(
    (a, b) =>
      SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type) ||
      DAYS.indexOf(a.day) - DAYS.indexOf(b.day) ||
      String(a.startTime).localeCompare(String(b.startTime))
  );
  // The schedule loaded but this course is not on it (an old link, or the schedule changed).
  const missing = schedule.status === 'none' || (schedule.status === 'ready' && !entry);

  const path = isSelf
    ? [isAdvising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'MY_SCHEDULE', 'COURSE_DETAILS']
    : [...(staff?.path || ['STAFF']), 'WEEKLY_SCHEDULE', 'COURSE_DETAILS'];

  return (
    <Shell
      path={path}
      backTo={backTo}
      tip="Back returns to the schedule with this course highlighted."
      keybar={[
        { label: 'COURSE', value: course?.courseCode || '–' },
        { label: 'TERM', value: term || '–' },
        { label: 'CREDIT HOURS', value: course?.creditHours != null ? `${course.creditHours}` : '–' }
      ]}
    >
      <PageHead
        title={course ? `${course.courseCode} · ${course.courseName}` : 'Course details'}
        subtitle={
          course
            ? [isSelf ? null : student.data?.fullName, term].filter(Boolean).join(' · ')
            : loading
              ? 'Loading the course…'
              : 'This course could not be opened.'
        }
      />
      {!isSelf && student.status === 'ready' && <StudentRecordTabs studentId={paramId} current="schedule" isAdvising={isAdvising} />}

      {failed && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the course</b>
            <span>{error}</span>
            <div>
              <button type="button" className="btn sm" onClick={reload}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <Window title="Course details" icon="cal">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {missing && (
        <Window title="Course details" icon="cal">
          <div className="empty">
            <b className="px">Course not found</b>
            <br />
            This course is not on {isSelf ? 'your' : 'this student’s'} schedule this term.
          </div>
          <div style={{ marginTop: 12 }}>
            <Link className="btn" to={schedulePath}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to the schedule
            </Link>
          </div>
        </Window>
      )}

      {entry && (
        <Window title={`Course details · ${course?.courseCode || 'Course'}`} icon="cal" bodyClassName="win-b col mc-details">
          <dl className="dl">
            <dt>Term</dt>
            <dd>{term || '—'}</dd>
            <dt>Credit hours</dt>
            <dd>{hoursLabel(course?.creditHours)}</dd>
            {isAdvising && (
              <>
                <dt>Type</dt>
                <dd>{entry.isMandatory === true ? 'Mandatory' : entry.isMandatory === false ? 'Optional' : '—'}</dd>
              </>
            )}
            {SLOT_TYPES.filter((type) => sessions.some((s) => s.type === type)).map((type) => (
              <FragmentPair key={type} term={type} value={[...new Set(sessions.filter((s) => s.type === type).map(sessionGroup))].join(', ')} />
            ))}
          </dl>
          {isSelf && isAdvising && sessions.length > 0 && (
            <SlotChangeNotice
              status={schedule.data?.status}
              reviewing={reviewing}
              requests={requests}
              deadline={deadline}
              deadlineText={deadlineText}
              onRetry={() => setRequestKey((k) => k + 1)}
            />
          )}
          {sessions.length === 0 ? (
            <p className="mut">No lecture, tutorial or lab is assigned for this course yet.</p>
          ) : (
            <DataTable
              label={`Sessions of ${course?.courseCode || 'this course'}`}
              className="mc-table"
              columns={isSelf && isAdvising ? [...SESSION_COLUMNS, changeColumn] : SESSION_COLUMNS}
              rows={sessions}
              getRowKey={(s) => String(s.slotId)}
            />
          )}
        </Window>
      )}

      {changing && course && (
        <SlotChangeModal course={course} slot={changing} termId={termId} onClose={() => setChanging(null)} onSent={requestSent} />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}

// req 40: tells the student whether they can request a slot change on this course now, and until when.
function SlotChangeNotice({ status, reviewing, requests, deadline, deadlineText, onRetry }) {
  if (!reviewing) {
    return (
      <p className="mut">
        Slot-change requests are open only while your schedule is Ready for Student Review. Your schedule is {status}.
      </p>
    );
  }
  if (requests.status === 'loading' || requests.status === 'idle') {
    return (
      <p className="px" role="status">
        Checking slot-change requests
        <span className="cur" />
      </p>
    );
  }
  if (requests.status === 'error') {
    return (
      <div className="alert" role="alert">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <div className="col" style={{ gap: 8 }}>
          <b className="px">Could not check slot-change requests</b>
          <span>{requests.error}</span>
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
  if (deadline === 'open') {
    return (
      <div className="alert info" role="note">
        <i className="ic ic-clock lg" aria-hidden="true" />
        <span>
          If a lecture, tutorial or lab doesn’t suit you, request a change to it until the advising deadline, {deadlineText}. You
          can’t change the slot yourself: your advisor or the coordinator answers the request.
        </span>
      </div>
    );
  }
  return (
    <div className="alert warn" role="note">
      <i className="ic ic-lock lg" aria-hidden="true" />
      <span>
        {deadline === 'passed'
          ? `The advising deadline passed on ${deadlineText}, so slot-change requests are closed.`
          : 'No advising deadline is set for this term yet, so slot-change requests are not open.'}
      </span>
    </div>
  );
}

// One <dt>/<dd> pair, so a list of them can sit straight inside a <dl>.
function FragmentPair({ term, value }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </>
  );
}
