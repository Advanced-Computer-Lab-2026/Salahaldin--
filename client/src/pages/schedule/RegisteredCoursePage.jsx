import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { DAYS, SLOT_TYPES, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { deadlineState } from '../../utils/preferences.js';
import { formatDate } from '../../utils/formatDate.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import SlotChangeModal from './SlotChangeModal.jsx';
import { STAFF, useStudentSchedule } from './useStudentSchedule.js';
import '../../components/schedule/RegisteredCourses.css';
import './RegisteredCoursePage.css';

const REVIEW_STATUSES = ['Ready for Student Review', 'Change Request Pending'];

const PERIOD = { '08:15': '1st', '08:30': '1st', '10:00': '2nd', '11:45': '3rd', '13:45': '4th', '15:45': '5th' };
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);
const groupTag = (s) =>
  s.type === 'Lecture' ? `L-${s.groupNumber}` : s.type === 'Tutorial' ? `T-${String(s.groupNumber).padStart(2, '0')}` : String(s.groupNumber).padStart(2, '0');
const dayTime = (s) => {
  if (!s.day) return '—';
  const period = PERIOD[s.startTime];
  return [`${String(s.day).slice(0, 3)}${period ? ` ${period}` : ''}`, s.startTime ? `${s.startTime}–${s.endTime}` : null].filter(Boolean).join(' · ');
};

const SESSION_COLUMNS = [
  { key: 'type', header: 'Type', width: '120px', render: (s) => s.type },
  { key: 'group', header: 'Group', width: 'minmax(0,0.7fr)', render: (s) => <span className="nm">{groupTag(s)}</span> },
  { key: 'when', header: 'Day · time', width: 'minmax(0,1.3fr)', render: dayTime },
  { key: 'room', header: 'Room', width: 'minmax(0,0.8fr)', render: (s) => s.room || '—' }
];

export default function RegisteredCoursePage() {
  const { user } = useAuth();
  const { studentId: paramId, courseId } = useParams();
  const location = useLocation();
  const { isSelf, student, schedule, isAdvising, failed, loading, error, reload } = useStudentSchedule(paramId);
  const staff = STAFF[getRoleKey(user)];

  const schedulePath = location.pathname.replace(/\/courses\/[^/]+\/?$/, '');
  const backTo = `${schedulePath}?course=${encodeURIComponent(courseId)}`;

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
        setRequests({ status: 'error', term: null, pending: new Set(), error: cleanMessage(err.message) });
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

  const changeColumn = {
    key: 'change',
    header: '',
    width: '200px',
    render: (s) =>
      requests.pending.has(String(s.slotId)) ? (
        <span className="chip amber">Change asked</span>
      ) : canRequest ? (
        <button
          type="button"
          className="btn sm"
          onClick={() => setChanging(s)}
          aria-label={`Request a change to your ${course?.courseCode || ''} ${s.type.toLowerCase()} ${s.groupNumber}`.replace(/\s+/g, ' ')}
        >
          Ask for a change…
        </button>
      ) : null
  };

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
  const missing = schedule.status === 'none' || (schedule.status === 'ready' && !entry);

  const path = isSelf
    ? [isAdvising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'MY_SCHEDULE', 'COURSE_DETAILS']
    : [...(staff?.path || ['STAFF']), 'WEEKLY_SCHEDULE', 'COURSE_DETAILS'];

  return (
    <Shell path={path} backTo={backTo} help="Back returns to the schedule with this course highlighted.">
      <PageHead
        title={course?.courseCode || 'Course details'}
        subtitle={
          course
            ? [
                isSelf ? null : student.data?.fullName,
                course.courseName,
                term,
                hoursLabel(course.creditHours),
                isAdvising && entry.isMandatory === true ? 'Mandatory' : isAdvising && entry.isMandatory === false ? 'Optional' : null
              ]
                .filter(Boolean)
                .join(' · ')
            : loading
              ? 'Loading the course…'
              : 'This course could not be opened.'
        }
      />

      {failed && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the course</b>
            <span>{cleanMessage(error)}</span>
            <div>
              <button type="button" className="btn sm" onClick={reload}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      )}

      {missing && (
        <section className="win" aria-label="Course details">
          <div className="empty rc-in">
            <b className="px">Course not found</b>
            <br />
            This course is not on {isSelf ? 'your' : 'this student’s'} schedule this term.
          </div>
          <div className="rc-in">
            <Link className="btn" to={schedulePath}>
              Back to the schedule
            </Link>
          </div>
        </section>
      )}

      {entry && (
        <section className="win" aria-label={`Sessions of ${course?.courseCode || 'this course'}`}>
          <div className="rescap">
            <b>Sessions · {sessions.length}</b>
          </div>
          {/* Sits by the Change column it explains, not in the page head (it made the head tall). */}
          {isSelf && isAdvising && sessions.length > 0 && (
            <div className="rc-note">
              <SlotChangeNotice
                status={schedule.data?.status}
                reviewing={reviewing}
                requests={requests}
                deadline={deadline}
                deadlineText={deadlineText}
                onRetry={() => setRequestKey((k) => k + 1)}
              />
            </div>
          )}
          {sessions.length === 0 ? (
            <p className="mut rc-in">No lecture, tutorial or lab is assigned for this course yet.</p>
          ) : (
            <DataTable
              label={`Sessions of ${course?.courseCode || 'this course'}`}
              className="mc-table rc-table"
              columns={isSelf && isAdvising ? [...SESSION_COLUMNS, changeColumn] : SESSION_COLUMNS}
              rows={sessions}
              getRowKey={(s) => String(s.slotId)}
            />
          )}
          {isAdvising && schedule.data?.bachelorProject?.included && (
            <p className="mut rc-in">Bachelor project taken in {schedule.data.bachelorProject.season}.</p>
          )}
        </section>
      )}

      {changing && course && <SlotChangeModal course={course} slot={changing} termId={termId} onClose={() => setChanging(null)} onSent={requestSent} />}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}

function SlotChangeNotice({ status, reviewing, requests, deadline, deadlineText, onRetry }) {
  if (!reviewing) return <span className="why">Changes can be asked for only while your schedule is ready for your review. It is {status}.</span>;
  if (requests.status === 'loading' || requests.status === 'idle') {
    return (
      <span className="px" role="status">
        Checking slot-change requests
        <span className="cur" />
      </span>
    );
  }
  if (requests.status === 'error') {
    return (
      <span className="why" role="alert">
        Could not check your requests: {cleanMessage(requests.error)}{' '}
        <button type="button" className="btn sm" onClick={onRetry}>
          Try again
        </button>
      </span>
    );
  }
  if (deadline === 'open')
    return <NextBox turn={false}>Asking for a change doesn’t move you yet; your advisor or the coordinator decides. Open until {deadlineText}.</NextBox>;
  return (
    <span className="why">
      {deadline === 'passed'
        ? `The advising deadline passed on ${deadlineText}, so changes are closed.`
        : 'No advising deadline is set for this term yet, so changes are not open.'}
    </span>
  );
}
