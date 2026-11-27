import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import Fold, { FoldAll } from '../../components/paper/Fold.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import WeekPlanner, { ChoicesSummary } from '../../components/paper/WeekPlanner.jsx';
import RegisteredCourses from '../../components/schedule/RegisteredCourses.jsx';
import MySlotChangeRequests from '../../components/schedule/MySlotChangeRequests.jsx';
import CalendarSync from '../../components/schedule/CalendarSync.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import ScheduleBuilderPage from '../advisor/ScheduleBuilderPage.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { getRoleKey } from '../../config/navigation.js';
import { schedulesApi } from '../../services/schedulesApi.js';
import { overviewApi } from '../../services/overviewApi.js';
import { preferencesApi } from '../../services/preferencesApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDateTime, formatDate } from '../../utils/formatDate.js';
import { daysOffText, groupText, plannerOf, timesText, toForm } from '../../utils/preferences.js';
import { DAYS, termLabel } from '../../utils/offerings.js';
import { saveFile } from '../../utils/saveFile.js';
import { STAFF, useStudentSchedule } from './useStudentSchedule.js';
import './WeeklySchedulePage.css';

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

function useSelfExtras(enabled, studentId, termId) {
  const [advisor, setAdvisor] = useState({ status: 'loading', data: null });
  const [prefs, setPrefs] = useState({ status: 'loading', data: null, error: '' });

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

  useEffect(() => {
    if (!enabled || !termId || !studentId) return undefined;
    const controller = new AbortController();
    setPrefs({ status: 'loading', data: null, error: '' });
    preferencesApi
      .get(studentId, termId, { signal: controller.signal })
      .then((data) => setPrefs({ status: data ? 'ready' : 'none', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setPrefs({ status: err.status === 404 ? 'none' : 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [enabled, studentId, termId]);

  return { advisor, prefs };
}

function prefSummary(form) {
  if (!form) return '';
  const parts = [];
  if (form.preferredDays.length) parts.push(`Prefer ${form.preferredDays.join(', ')}`);
  if (form.avoidedDays.length) parts.push(`Avoid ${form.avoidedDays.join(', ')}`);
  return parts.join(' · ') || 'No day preferences';
}

function PreferencesFold({ prefs, term }) {
  const form = prefs.status === 'ready' ? toForm(prefs.data) : null;
  const planner = form ? plannerOf(form) : null;
  const when = prefs.data?.updatedAt ? `submitted ${formatDateTime(prefs.data.updatedAt)}` : '';
  const summary =
    prefs.status === 'ready'
      ? [prefSummary(form), when].filter(Boolean).join(' · ')
      : prefs.status === 'none'
        ? 'Not submitted yet'
        : prefs.status === 'error'
          ? 'Could not load'
          : 'Loading…';
  return (
    <div className="sect">
      <Fold
        id="ws.prefs"
        level="h2"
        title="My preferences"
        summary={summary}
        right={
          <Link className="btn sm" to="/advising/preferences">
            {prefs.status === 'ready' ? 'Edit preferences →' : 'Add preferences →'}
          </Link>
        }
      >
        {prefs.status === 'error' && <p className="mut ws-in">{prefs.error}</p>}
        {prefs.status === 'none' && (
          <p className="mut ws-in">You have not sent preferences for {term || 'this term'}. Your advisor builds your schedule either way.</p>
        )}
        {form && (
          <div className="spref">
            <WeekPlanner small term={term} days={planner.days} periods={planner.periods} label="Your week" />
            <ChoicesSummary
              small
              label="Your choices"
              rows={[
                ['Prefer', form.preferredDays.join(', ') || 'No preference'],
                ['Avoid', form.avoidedDays.join(', ') || 'No preference'],
                ['Times', timesText(form)],
                ['Groups', form.preferredGroups.length ? form.preferredGroups.map(groupText).join(', then ') : 'No preference'],
                ['Days off', daysOffText(form.desiredDaysOff)],
                ['Note', form.note.trim() || 'No note']
              ]}
              footer={prefs.data?.updatedAt ? `Submitted ${formatDateTime(prefs.data.updatedAt)}` : null}
            />
          </div>
        )}
      </Fold>
    </div>
  );
}

export default function WeeklySchedulePage() {
  const { user } = useAuth();
  const { studentId: paramId } = useParams();
  const location = useLocation();
  const { isSelf, studentId, student, schedule, isAdvising, failed, loading, error, reload } = useStudentSchedule(paramId);
  const roleKey = getRoleKey(user);
  const staff = STAFF[roleKey];
  const withBuilder = !isSelf && isAdvising && (roleKey === 'advisor' || roleKey === 'coordinator');
  const selfAdvising = isSelf && isAdvising;
  const currentTerm = useCurrentTerm(selfAdvising);

  const data = schedule.data;
  const term = data ? termLabel(data.academicTerm) : currentTerm ? termLabel(currentTerm) : '';
  const termId = data?.academicTerm?._id || currentTerm?._id || currentTerm?.id;
  const { advisor, prefs } = useSelfExtras(selfAdvising, studentId, termId);
  const name = isSelf ? 'My schedule' : student.data?.fullName || 'Schedule';
  const sessions = data ? toSessions(data.weekly) : [];
  const daysOff = data ? DAYS.filter((d) => !(data.weekly[d] || []).length) : [];
  const courseCount = data?.courses?.length || 0;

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
      setPdf({ busy: '', error: cleanMessage(err.message) });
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
      setPdf({ busy: '', error: cleanMessage(err.message) });
    }
  };

  if (withBuilder) return <ScheduleBuilderPage />;

  const shownStatus = isSelf
    ? (data?.status && !HIDDEN_FROM_STUDENT.includes(data.status) ? data.status : '') ||
      (advisor.data?.workflowStatus && !HIDDEN_FROM_STUDENT.includes(advisor.data.workflowStatus) ? advisor.data.workflowStatus : '')
    : data?.status || '';
  const adv = advisor.data?.assignedAdvisor;
  const deadline = currentTerm?.advisingDeadline;

  const subtitle = isSelf ? (
    isAdvising ? (
      <>
        {[term, adv ? `Your advisor: ${adv.fullName}` : advisor.status === 'ready' ? 'No advisor yet' : null].filter(Boolean).join(' · ')}
        {adv?.gucEmail && (
          <>
            {' · '}
            <a href={`mailto:${adv.gucEmail}`}>{adv.gucEmail}</a>
          </>
        )}
      </>
    ) : (
      [term, data?.groupNumber != null ? `Group ${data.groupNumber}` : null].filter(Boolean).join(' · ') ||
      'Your weekly classes and registered courses this term'
    )
  ) : (
    term
  );

  const box = selfAdvising ? (
    data && REVIEW.includes(data.status) ? (
      <NextBox turn>check your schedule. Ask for a slot change{deadline ? ` before ${formatDate(deadline)}` : ''} if one doesn’t work.</NextBox>
    ) : data?.isFinal ? (
      <NextBox turn={false}>Your schedule is final. Download it or add it to your calendar.</NextBox>
    ) : schedule.status === 'none' ? (
      <NextBox turn={false}>Your advisor is building your schedule.</NextBox>
    ) : null
  ) : null;

  const actions = isSelf && schedule.status === 'ready' && (
    <>
      <button type="button" className="btn" onClick={printPdf} disabled={!canExport || pdf.busy !== ''} aria-describedby="ws-why">
        {pdf.busy === 'print' ? 'Opening…' : 'Print'}
      </button>
      <button type="button" className="btn" onClick={downloadPdf} disabled={!canExport || pdf.busy !== ''} aria-describedby="ws-why">
        {pdf.busy === 'download' ? 'Preparing PDF…' : 'Download PDF'}
      </button>
    </>
  );

  return (
    <Shell
      path={path}
      showBack={!isSelf}
      backTo={isSelf ? undefined : staff?.listTo}
      help={
        isSelf
          ? 'Blue blocks are lectures, amber are tutorials and green are labs. Open a course to see its slots or ask for a change.'
          : 'This is a read-only view of the student’s schedule. Open a course to see its details.'
      }
    >
      <PageHead
        title={name}
        chip={shownStatus ? <span className={statusChipClass(shownStatus)}>{shownStatus}</span> : null}
        subtitle={subtitle}
        actions={actions || undefined}
        box={
          box ||
          (isSelf && schedule.status === 'ready' && !canExport ? (
            <span className="why" id="ws-why">
              <i className="ic ic-warn" aria-hidden="true" />
              Download and print open once your schedule is final
            </span>
          ) : null)
        }
      />
      <RecordTabs
        hidden={isSelf}
        studentId={paramId}
        current="schedule"
        isAdvising={isAdvising}
        student={student.status === 'ready' ? student.data : null}
        failedStatus={student.code}
      >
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
            <FoldAll />
            <section className="win ws-body" aria-label={name}>
              {selfAdvising && <PreferencesFold prefs={prefs} term={term} />}

              {schedule.status === 'none' && (
                <div className="empty ws-in">
                  <b className="px">{isSelf && isAdvising ? 'Not ready yet' : 'No schedule yet'}</b>
                  <br />
                  {emptyMessage({ isSelf, isAdvising })}
                  {roleKey === 'coordinator' && !isAdvising && (
                    <div className="ws-go">
                      <span className="mut">A normal student gets a schedule when you assign them to a schedule template.</span>
                      <Link className="btn pri" to="/coordinator/templates">
                        Schedule templates →
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {data && (
                <>
                  <div className="sect">
                    <Fold
                      id="ws.week"
                      level="h2"
                      title="Week"
                      summary={['Saturday to Thursday', daysOff.length ? `${daysOff.join(', ')} off` : 'No day off'].join(' · ')}
                      right={<span className="mut">Days off are shaded</span>}
                    >
                      {sessions.length ? (
                        <WeeklyCalendar label={`${name}, ${term}`} sessions={sessions} />
                      ) : (
                        <p className="mut ws-in">No lecture, tutorial or lab is on this schedule yet.</p>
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
                      <RegisteredCourses bare schedule={data} isAdvising={isAdvising} coursePath={(courseId) => `${location.pathname}/courses/${courseId}`} />
                    </Fold>
                  </div>
                </>
              )}
            </section>
          </>
        )}

        {selfAdvising && <MySlotChangeRequests isFinal={Boolean(data?.isFinal)} deadline={deadline} onToast={setToast} />}

        {isSelf && data && <CalendarSync isFinal={Boolean(data.isFinal)} onSynced={setToast} />}

        <Toast message={toast} onClose={closeToast} />
      </RecordTabs>
    </Shell>
  );
}
