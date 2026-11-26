import { useCallback, useState } from 'react';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import RegisteredCourses from '../../components/schedule/RegisteredCourses.jsx';
import CalendarSync from '../../components/schedule/CalendarSync.jsx';
import MySlotChangeRequests from '../../components/schedule/MySlotChangeRequests.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import RecordTabs, { RecordSection } from '../../components/RecordTabs.jsx';
import ScheduleBuilderPage from '../advisor/ScheduleBuilderPage.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { schedulesApi } from '../../services/schedulesApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './WeeklySchedulePage.css';
import { DAYS, termLabel } from '../../utils/offerings.js';
import { saveFile } from '../../utils/saveFile.js';
import { STAFF, useStudentSchedule } from './useStudentSchedule.js';

const HIDDEN_FROM_STUDENT = ['Not Started', 'Draft', 'Reopened'];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function toSessions(weekly) {
  return Object.values(weekly || {})
    .flat()
    .map((s) => ({
      key: `${s.slotId}-${s.courseCode}`,
      type: s.type,
      code: s.courseCode,
      name: s.courseName,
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
  const location = useLocation();
  const { isSelf, studentId, student, schedule, isAdvising, failed, loading, error, reload } = useStudentSchedule(paramId);
  const roleKey = getRoleKey(user);
  const staff = STAFF[roleKey];
  const withBuilder = !isSelf && isAdvising && (roleKey === 'advisor' || roleKey === 'coordinator');
  const currentTerm = useCurrentTerm(isSelf && isAdvising);

  const data = schedule.data;
  const term = data ? termLabel(data.academicTerm) : '';
  const name = isSelf ? 'My schedule' : student.data?.fullName || 'Schedule';
  const sessions = data ? toSessions(data.weekly) : [];
  const daysOff = data ? DAYS.filter((d) => !(data.weekly[d] || []).length) : [];
  const mandatory = data ? data.courses.filter((c) => c.isMandatory === true).length : 0;

  const path = isSelf
    ? [isAdvising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'MY_SCHEDULE']
    : [...(staff?.path || ['STAFF']), student.data?.fullName || 'SCHEDULE'];

  const [pdf, setPdf] = useState({ busy: '', error: '' });
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const canExport = isSelf && schedule.status === 'ready' && data?.isFinal;
  const fileName = data
    ? `schedule-${student.data?.studentId || 'student'}-${data.academicTerm.season}-${data.academicTerm.year}.pdf`.toLowerCase()
    : 'schedule.pdf';

  const fetchPdf = () => schedulesApi.downloadPdf(isAdvising ? 'advising' : 'normal', studentId, data.academicTerm._id);

  const downloadPdf = async () => {
    setPdf({ busy: 'download', error: '' });
    try {
      saveFile(await fetchPdf(), fileName);
      setPdf({ busy: '', error: '' });
      setToast(`Your ${term} schedule was downloaded as a PDF.`);
    } catch (err) {
      setPdf({ busy: '', error: err.message });
    }
  };

  const printPdf = async () => {
    const tab = window.open('', '_blank');
    setPdf({ busy: 'print', error: '' });
    try {
      const blob = await fetchPdf();
      if (tab) {
        const url = URL.createObjectURL(blob);
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        setToast('Your schedule opened in a new tab. Use its Print button.');
      } else {
        saveFile(blob, fileName);
        setToast('The new tab was blocked, so the PDF was downloaded instead. Open it to print.');
      }
      setPdf({ busy: '', error: '' });
    } catch (err) {
      tab?.close();
      setPdf({ busy: '', error: err.message });
    }
  };

  const exportActions = isSelf && schedule.status === 'ready' && (
    <div className="col ws-g6 ws-end">
      <div className="row wrap">
        <button type="button" className="btn" onClick={printPdf} disabled={!canExport || pdf.busy !== ''}>
          <i className="ic ic-print" aria-hidden="true" />
          {pdf.busy === 'print' ? 'Opening…' : 'Print'}
        </button>
        <button type="button" className="btn pri" onClick={downloadPdf} aria-describedby="weeklyschedule-why-0" disabled={!canExport || pdf.busy !== ''}>
          <i className="ic ic-down" aria-hidden="true" />
          {pdf.busy === 'download' ? 'Preparing PDF…' : 'Download PDF'}
        </button>
      </div>
      {!canExport && <ReasonBox id="weeklyschedule-why-0">Download and print open once your schedule is processed.</ReasonBox>}
    </div>
  );

  return (
    <Shell
      path={path}
      showBack={!isSelf || isAdvising}
      backTo={isSelf ? '/advising/overview' : staff?.listTo}
      help={
        isSelf
          ? 'Blue blocks are lectures, amber are tutorials and green are labs. Select a course below to see its details.'
          : 'This is a read-only view of the student’s schedule. Select a course to see its details.'
      }
    >
      <PageHead
        title={name}
        subtitle={
          isSelf
            ? data
              ? `${term}${!isAdvising && data.groupNumber != null ? ` · Group ${data.groupNumber}` : ''}`
              : 'Your weekly classes and registered courses this term.'
            : [student.data?.studentId, term].filter(Boolean).join(' · ')
        }
        actions={isSelf ? exportActions : undefined}
      />
      <RecordTabs hidden={isSelf} studentId={paramId} current="schedule" isAdvising={isAdvising} student={student.status === 'ready' ? student.data : null} failedStatus={student.code}>
        {withBuilder && (
          <>
            <RecordSection title="Schedule builder" id="builder">
              <ScheduleBuilderPage />
            </RecordSection>
            <div className="shd wk-head" id="week">
              <h2>Registered schedule this term</h2>
            </div>
          </>
        )}

        {pdf.error && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col ws-g8">
              <b className="px">Could not get the PDF</b>
              <span>{pdf.error}</span>
              <span>Your schedule below is still correct.</span>
            </div>
          </div>
        )}

        {failed && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col ws-g8">
              <b className="px">Could not load the schedule</b>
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
              <div className="ws-mt12">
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
                <div className="col ws-g6">
                  <span>
                    Status: <span className={statusChipClass(data.status)}>{data.status}</span>
                  </span>
                  <span>
                    {data.isFinal ? 'Your schedule is processed and final.' : 'This is your completed draft. It becomes final once your advisor processes it.'}
                  </span>
                  {['Ready for Student Review', 'Change Request Pending'].includes(data.status) && (
                    <span>To ask for a different lecture, tutorial or lab, open its course below and choose Request a change.</span>
                  )}
                </div>
              </div>
            )}
            {!isSelf && isAdvising && HIDDEN_FROM_STUDENT.includes(data.status) && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div>{name.split(' ')[0]} can't see this schedule until it is marked Ready for Student Review.</div>
              </div>
            )}

            <div className={`facts ${withBuilder ? 'n3' : 'n4'}`}>
              {!withBuilder && (
                <span>
                  <span className="k">Status</span>
                  <span className={`${statusChipClass(data.status)} ws-self`}>{data.status}</span>
                  <small className="sm">{data.isFinal ? 'Final schedule' : 'Not final yet'}</small>
                </span>
              )}
              <span>
                <span className="k">Courses</span>
                <b className="v big">{data.courses.length}</b>
                <small className="sm">
                  {isAdvising ? plural(mandatory, 'mandatory course', 'mandatory courses') : data.groupNumber != null ? `Study group ${data.groupNumber}` : term}
                </small>
              </span>
              <span>
                <span className="k">Credit hours</span>
                <b className="v big">{data.totalCreditHours}</b>
                <small className="sm">Registered this term</small>
              </span>
              <span>
                <span className="k">Classes a week</span>
                <b className="v big">{sessions.length}</b>
                <small className="sm">{daysOff.length ? `Day off: ${daysOff.join(', ')}` : 'No day off'}</small>
              </span>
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

            <div id="registered-courses">
              <RegisteredCourses schedule={data} isAdvising={isAdvising} coursePath={(courseId) => `${location.pathname}/courses/${courseId}`} />
            </div>

            {isSelf && isAdvising && (
              <MySlotChangeRequests
                isFinal={Boolean(data.isFinal)}
                deadline={currentTerm && String(currentTerm._id || currentTerm.id) === String(data.academicTerm?._id) ? currentTerm.advisingDeadline : null}
                onToast={setToast}
              />
            )}

            {isSelf && <CalendarSync isFinal={Boolean(data.isFinal)} onSynced={setToast} />}
          </>
        )}

        <Toast message={toast} onClose={closeToast} />
      </RecordTabs>
    </Shell>
  );
}
