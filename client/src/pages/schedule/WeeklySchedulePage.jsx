import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import Fold, { FoldAll } from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import RegisteredCourses from '../../components/schedule/RegisteredCourses.jsx';
import MySlotChangeRequests from '../../components/schedule/MySlotChangeRequests.jsx';
import { CalendarAlerts, CalendarButton, useCalendarSync } from '../../components/schedule/CalendarSync.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import ScheduleBuilderPage from '../advisor/ScheduleBuilderPage.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { getRoleKey } from '../../config/navigation.js';
import { schedulesApi } from '../../services/schedulesApi.js';
import { overviewApi } from '../../services/overviewApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { DAYS, termLabel } from '../../utils/offerings.js';
import { STAFF, useStudentSchedule } from './useStudentSchedule.js';
import EmptyState from '../../components/ui/EmptyState.jsx';
import './WeeklySchedulePage.css';
import PdfMenu from '../../components/ui/PdfMenu.jsx';

const HIDDEN_FROM_STUDENT = ['Not Started', 'Draft', 'Reopened'];
const REVIEW = ['Ready for Student Review', 'Change Request Pending'];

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
  if (isSelf && isAdvising) return 'Your advisor is still building your schedule. It shows here once they mark it ready for your review.';
  if (isSelf) return 'You have no schedule for this term yet. It shows here once the coordinator assigns you to a study group.';
  return 'This student has no schedule for the current term yet.';
}

function useSelfAdvisor(enabled) {
  const [advisor, setAdvisor] = useState({ status: 'loading', data: null });

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    overviewApi
      .get({ signal: controller.signal })
      .then((data) => setAdvisor({ status: 'ready', data }))
      .catch((err) => {
        if (err.name !== 'AbortError') setAdvisor({ status: 'error', data: null });
      });
    return () => controller.abort();
  }, [enabled]);

  return advisor;
}

export default function WeeklySchedulePage() {
  const { user } = useAuth();
  const { studentId: paramId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Google always returns to My schedule; a connect started on My exams goes back there with the result.
  useEffect(() => {
    const result = new URLSearchParams(location.search).get('calendar');
    const back = sessionStorage.getItem('calendarReturn');
    if (!result || !back) return;
    sessionStorage.removeItem('calendarReturn');
    if (back.startsWith('/') && !back.startsWith('//')) navigate(`${back}?calendar=${encodeURIComponent(result)}`, { replace: true });
  }, [location.search, navigate]);
  const { isSelf, studentId, student, schedule, isAdvising, failed, loading, error, reload } = useStudentSchedule(paramId);
  const roleKey = getRoleKey(user);
  const staff = STAFF[roleKey];
  const withBuilder = !isSelf && isAdvising && (roleKey === 'advisor' || roleKey === 'coordinator');
  const selfAdvising = isSelf && isAdvising;
  const currentTerm = useCurrentTerm(selfAdvising);

  const data = schedule.data;
  const term = data ? termLabel(data.academicTerm) : currentTerm ? termLabel(currentTerm) : '';
  const advisor = useSelfAdvisor(selfAdvising);
  const name = isSelf ? 'My schedule' : student.data?.fullName || 'Schedule';
  const sessions = data ? toSessions(data.weekly) : [];
  const daysOff = data ? DAYS.filter((d) => !(data.weekly[d] || []).length) : [];
  const courseCount = data?.courses?.length || 0;

  const path = isSelf
    ? [isAdvising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'MY_SCHEDULE']
    : [...(staff?.path || ['STAFF']), student.data?.fullName || 'SCHEDULE'];

  const [pdf, setPdf] = useState({ busy: '', error: '' });
  const [toast, setToast] = useState('');
  const [confirming, setConfirming] = useState(false);
  const closeToast = useCallback(() => setToast(''), []);
  const canExport = isSelf && schedule.status === 'ready' && data?.isFinal;
  const cal = useCalendarSync(Boolean(canExport), setToast);
  const fileName = data
    ? `schedule-${student.data?.studentId || 'student'}-${data.academicTerm.season}-${data.academicTerm.year}.pdf`.toLowerCase()
    : 'schedule.pdf';

  const fetchPdf = () => schedulesApi.downloadPdf(isAdvising ? 'advising' : 'normal', studentId, data.academicTerm._id);

  if (withBuilder) return <ScheduleBuilderPage />;

  const shownStatus = isSelf
    ? !isAdvising
      ? ''
      : (data?.status && !HIDDEN_FROM_STUDENT.includes(data.status) ? data.status : '') ||
        (advisor.data?.workflowStatus && !HIDDEN_FROM_STUDENT.includes(advisor.data.workflowStatus) ? advisor.data.workflowStatus : '')
    : data?.status || '';
  const adv = advisor.data?.assignedAdvisor;
  const deadline = currentTerm?.advisingDeadline;

  const subtitle = isSelf ? (
    isAdvising ? (
      <>
        {adv ? `Advisor: ${adv.fullName}` : advisor.status === 'ready' ? 'No advisor yet' : null}
        {adv?.gucEmail && (
          <>
            {' · '}
            <a href={`mailto:${adv.gucEmail}`}>{adv.gucEmail}</a>
          </>
        )}
      </>
    ) : data?.groupNumber != null ? (
      `Group ${data.groupNumber}`
    ) : (
      ''
    )
  ) : (
    term
  );

  const confirm = async () => {
    setConfirming(true);
    try {
      await schedulesApi.confirmReview(studentId, data.academicTerm._id);
      setToast('Schedule confirmed. Your advisor can now process it.');
      reload();
    } catch (err) {
      setToast(cleanMessage(err.message));
    } finally {
      setConfirming(false);
    }
  };

  const box = selfAdvising ? (
    data && (data.status === 'Change Request Pending' || (REVIEW.includes(data.status) && advisor.data?.workflowStatus === 'Change Request Pending')) ? (
      <NextBox turn={false}>Your slot-change request is waiting for your advisor. You can confirm your schedule once it is answered.</NextBox>
    ) : data && REVIEW.includes(data.status) && !data.studentConfirmedAt ? (
      <NextBox turn>
        check your schedule. Open a course to ask for a slot change if one doesn’t work, or confirm it if it’s fine.{' '}
        <button type="button" className="btn sm" onClick={confirm} disabled={confirming}>
          {confirming ? 'Confirming…' : 'Confirm my schedule'}
        </button>
      </NextBox>
    ) : data?.studentConfirmedAt && !data.isFinal ? (
      <NextBox turn={false}>You confirmed this schedule. Your advisor will process it next.</NextBox>
    ) : data?.isFinal ? (
      <NextBox turn={false}>Your schedule is final. Download it or add it to your calendar.</NextBox>
    ) : null
  ) : null;

  const actions = canExport ? (
    <>
      <PdfMenu
        fetchPdf={fetchPdf}
        fileName={fileName}
        onStart={() => setPdf({ busy: '', error: '' })}
        onMessage={(text) => setToast(`${term} schedule: ${text}`)}
        onError={(error) => setPdf({ busy: '', error })}
      />
      <CalendarButton cal={cal} />
    </>
  ) : null;

  return (
    <Shell
      path={path}
      showBack={!isSelf}
      backTo={isSelf ? undefined : staff?.listTo}
      help={
        isSelf
          ? 'Blue is a lecture, amber a tutorial, green a lab. Open a course to see its slots or ask for a change.'
          : 'A read-only view of the student’s schedule. Open a course for its details.'
      }
    >
      <PageHead
        title={name}
        chip={shownStatus ? <span className={statusChipClass(shownStatus)}>{shownStatus}</span> : null}
        subtitle={subtitle}
        actions={actions || undefined}
        box={box}
      />
      <RecordTabs
        hidden={isSelf}
        studentId={paramId}
        current="schedule"
        isAdvising={isAdvising}
        student={student.status === 'ready' ? student.data : null}
        failedStatus={student.code}
      >
        {canExport && <CalendarAlerts cal={cal} />}

        {pdf.error && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <span>Could not get the PDF: {pdf.error} Your schedule below is still correct.</span>
          </div>
        )}

        {failed && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col ws-g8">
              <b className="px">Could not load the schedule</b>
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

        {!isSelf && isAdvising && data && HIDDEN_FROM_STUDENT.includes(data.status) && (
          <div className="alert warn" role="status">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div>{name.split(' ')[0]} can’t see this schedule until it is marked ready for their review.</div>
          </div>
        )}

        {(schedule.status === 'ready' || schedule.status === 'none' || (selfAdvising && !loading && !failed)) && (
          <>
            {!isSelf && <FoldAll />}
            <section className={`win ws-body ${isSelf ? 'ws-self' : ''}`.trim()} aria-label={name}>
              {schedule.status === 'none' && (
                <EmptyState
                  title={isSelf && isAdvising ? 'Not ready yet' : 'No schedule yet'}
                  action={
                    roleKey === 'coordinator' && !isAdvising ? (
                      <div className="ws-go">
                        <span className="mut">A normal student gets a schedule when you assign them to a schedule template.</span>
                        <Link className="btn pri" to="/coordinator/templates">
                          Schedule templates →
                        </Link>
                      </div>
                    ) : null
                  }
                >
                  {emptyMessage({ isSelf, isAdvising })}
                </EmptyState>
              )}

              {data && (
                <>
                  <div className="sect">
                    <Fold
                      id="ws.week"
                      level="h2"
                      title={isSelf ? 'Weekly schedule' : 'Week'}
                      summary={isSelf ? '' : ['Saturday to Thursday', daysOff.length ? `${daysOff.join(', ')} off` : 'No day off'].join(' · ')}
                      right={isSelf ? null : <span className="mut">Days off are shaded</span>}
                    >
                      {sessions.length ? (
                        <WeeklyCalendar compact={isSelf} label={`${name}, ${term}`} sessions={sessions} />
                      ) : (
                        <EmptyState title="No classes yet">No lecture, tutorial or lab is on this schedule yet.</EmptyState>
                      )}
                    </Fold>
                  </div>
                  <div className="sect" id="registered-courses">
                    <Fold
                      id="ws.courses"
                      level="h2"
                      title="Registered courses"
                      summary={`${courseCount} ${courseCount === 1 ? 'course' : 'courses'} · ${data.totalCreditHours} credit hours`}
                    >
                      <RegisteredCourses
                        bare
                        studentView={isSelf}
                        schedule={data}
                        isAdvising={isAdvising}
                        coursePath={(courseId) => `${location.pathname}/courses/${courseId}`}
                      />
                    </Fold>
                  </div>
                </>
              )}
            </section>
          </>
        )}

        {selfAdvising && <MySlotChangeRequests isFinal={Boolean(data?.isFinal)} deadline={deadline} onToast={setToast} />}

        <Toast message={toast} onClose={closeToast} />
      </RecordTabs>
    </Shell>
  );
}
