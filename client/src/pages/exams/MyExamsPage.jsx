import { useCallback, useEffect, useState } from 'react';
import { clock12 } from '../../utils/appointments.js';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import ExamWeekBoard from '../../components/exams/ExamWeekBoard.jsx';
import './MyExamsPage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examSchedulesApi } from '../../services/examSchedulesApi.js';
import { calendarIntegrationApi, isGoogleConsentUrl } from '../../services/calendarIntegrationApi.js';
import { saveFile } from '../../utils/saveFile.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';

// Exam timetabling, screen 7 (Normal and Advising Students): my own exams of the published exam timetable, as a week
// laid out like Book an appointment (a row per day, a column per sitting time; ExamWeekBoard): course, rooms,
// "Second chance midterm" where it is one, and my own warnings (two at once, too many in a day).
// Midterms / Finals switch (?kind=); without it the server shows the Final when published, else the Midterm. Before
// publishing the API answers 404, shown as an empty state. Download as a PDF, and add the sittings to Google Calendar
// (connecting the calendar goes through Google, which returns to My schedule; that page sends the student back here).
//   /student/exams   ·   /advising/exams

const VIEWERS = {
  normalStudent: { segment: 'STUDENT' },
  advisingStudent: { segment: 'ADVISING' }
};
const RETURNS = {
  connected: 'Google Calendar connected. Press Add to Google Calendar to add your exams.',
  denied: 'You cancelled on Google, so nothing was connected.',
  error: 'Google did not complete the connection. Try again.'
};
const KINDS = [
  { value: 'Midterm', label: 'Midterms' },
  { value: 'Final', label: 'Finals' }
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
// Today in Cairo as YYYY-MM-DD, to find the next exam.
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

export default function MyExamsPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.normalStudent;
  const [params, setParams] = useSearchParams();
  const kind = KINDS.some((k) => k.value === params.get('kind')) ? params.get('kind') : '';
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [cal, setCal] = useState({ status: 'loading', connected: false, examSyncs: [] });
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((prev) => ({ status: 'loading', data: prev.data, error: null }));
    examSchedulesApi
      .mine({ kind }, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => err.name !== 'AbortError' && setView({ status: err.status === 404 ? 'unpublished' : 'error', data: null, error: err }));
    return () => controller.abort();
  }, [kind, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    examSchedulesApi
      .calendarStatus({ signal: controller.signal })
      .then((s) => setCal({ status: 'ready', connected: Boolean(s?.connected), examSyncs: s?.examSyncs || [] }))
      .catch((err) => err.name !== 'AbortError' && setCal({ status: 'unknown', connected: false, examSyncs: [] }));
    return () => controller.abort();
  }, []);

  const calendarResult = params.get('calendar');
  useEffect(() => {
    if (!calendarResult) return;
    setToast(RETURNS[calendarResult] || RETURNS.error);
    const nextParams = new URLSearchParams(params);
    nextParams.delete('calendar');
    setParams(nextParams, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarResult]);

  const connect = async () => {
    setBusy('connect');
    setProblem(null);
    try {
      const res = await calendarIntegrationApi.connectUrl();
      if (!isGoogleConsentUrl(res?.url)) throw new Error('The server did not give a Google sign-in address. Try again later.');
      sessionStorage.setItem('calendarReturn', window.location.pathname);
      window.location.assign(res.url);
    } catch (err) {
      setProblem({ title: 'Could not open Google', message: err.message });
      setBusy('');
    }
  };

  const data = view.data; // kept while another kind loads
  const period = data?.period;
  const shownKind = period?.kind || kind || '';
  const filter = period ? { academicTerm: data.academicTerm._id, kind: period.kind } : { kind };

  // The next sitting from today.
  const today = cairoToday();
  const next = (data?.exams || []).find((e) => e.date >= today);
  const synced = period ? cal.examSyncs.find((s) => String(s.examPeriod) === String(period._id)) : null;
  const outdated = synced && period && synced.revision !== null && synced.revision < period.revision;

  const setKind = (value) => {
    const nextParams = new URLSearchParams(params);
    if (value) nextParams.set('kind', value);
    else nextParams.delete('kind');
    setParams(nextParams, { replace: true });
  };

  const download = async () => {
    setBusy('pdf');
    setProblem(null);
    try {
      const blob = await examSchedulesApi.download(filter);
      saveFile(blob, `my-exams-${data.academicTerm.season}-${data.academicTerm.year}-${period.kind}.pdf`.toLowerCase());
      setToast('Your exam schedule was downloaded as a PDF.');
    } catch (err) {
      setProblem({ title: 'The PDF could not be made', message: err.message });
    } finally {
      setBusy('');
    }
  };

  const sync = async () => {
    setBusy('sync');
    setProblem(null);
    try {
      const res = await examSchedulesApi.syncToCalendar(filter);
      setCal((c) => ({
        ...c,
        connected: true,
        examSyncs: [...c.examSyncs.filter((s) => String(s.examPeriod) !== String(period._id)), { examPeriod: period._id, revision: res.revision ?? period.revision, syncedAt: res.syncedAt, events: res.eventsCreated }]
      }));
      setToast(`${plural(res.eventsCreated, 'exam was', 'exams were')} added to your Google Calendar.${res.removed ? ' The old ones were replaced.' : ''}`);
    } catch (err) {
      if (err.status === 409 && /connect/i.test(err.message)) setCal((c) => ({ ...c, connected: false }));
      setProblem({ title: 'Not added to your calendar', message: err.message });
    } finally {
      setBusy('');
    }
  };

  const kindSwitch = (
    <div className="me-kinds" role="group" aria-label="Which exams">
      {KINDS.map((k) => (
        <button key={k.value} type="button" className={`btn sm${shownKind === k.value ? ' on' : ''}`} aria-pressed={shownKind === k.value} onClick={() => setKind(k.value)}>
          {k.label}
        </button>
      ))}
    </div>
  );

  let body;
  if (view.status === 'loading' && !view.data) {
    body = (
      <p className="px" role="status">
        Loading your exams…
      </p>
    );
  } else if (view.status === 'unpublished') {
    body = (
      <section className="win">
        <div className="me-bar">{kindSwitch}</div>
        <S3State title="Not published yet">
          Your {kind ? `${kind.toLowerCase()} ` : ''}exam timetable is not published yet. You get a notification as soon as it is.
          {kind ? '' : ' Check the other kind of exams with the buttons above.'}
        </S3State>
      </section>
    );
  } else if (view.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        Your exams could not load. {view.error?.message}
      </S3State>
    );
  } else if (data) {
    const { summary } = data;
    body = (
      <>
        {summary.clashes > 0 && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <span>Two of your exams are at the same time (marked below). Tell your coordinator so one can be moved.</span>
          </div>
        )}
        {summary.overloadDays > 0 && (
          <div className="alert warn" role="status">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <span>
              You have more exams than allowed on {plural(summary.overloadDays, 'day', 'days')} (marked below). Tell your coordinator.
            </span>
          </div>
        )}
        {problem && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-4">
              <b className="px">{problem.title}</b>
              <span>{cleanMessage(problem.message)}</span>
            </div>
          </div>
        )}

        <section className="win" aria-labelledby="me-list">
          <div className="win-t wt">
            <span className="t" id="me-list">
              {data.academicTerm.label} {period.kind.toLowerCase()}s
            </span>
          </div>
          <div className="me-bar">
            {kindSwitch}
            <span className="sp" />
            <span className="cap">
              {plural(summary.exams, 'exam', 'exams')}
              {summary.secondChance ? ` + ${plural(summary.secondChance, 'second-chance midterm', 'second-chance midterms')}` : ''} · {dayText(period.startDate)} to {dayText(period.endDate)}
            </span>
          </div>
          {next && (
            <p className="me-next">
              <i className="ic ic-clock" aria-hidden="true" />
              Next: <b>{next.course?.courseCode}</b> {next.label.toLowerCase()},{' '}
              {next.date === today ? 'today' : daysBetween(today, next.date) === 1 ? 'tomorrow' : `in ${daysBetween(today, next.date)} days`} at {clock12(next.startTime)}
            </p>
          )}
          {data.exams.length === 0 ? (
            <S3State title="No exams">You have no exams in this period.</S3State>
          ) : (
            <ExamWeekBoard key={period._id} exams={data.exams} today={today} focusDate={next?.date} />
          )}
        </section>
      </>
    );
  }

  return (
    <Shell path={[viewer.segment, 'MY_EXAMS']} help="Your exams of the published exam timetable. Download them as a PDF or add them to your Google Calendar.">
      <div className="s3">
        <PageHead
          title="My exams"
          subtitle={
            period
              ? `${data.academicTerm.label} ${period.kind} · published ${period.publishedAt ? dayText(new Date(period.publishedAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })) : ''}${period.revision ? ` · V${period.revision}` : ''}`
              : 'Your exam days, times and rooms, once the timetable is published.'
          }
          actions={
            data && (
              <div className="me-acts">
                <button type="button" className="btn" onClick={download} disabled={busy !== '' || data.exams.length === 0}>
                  <i className="ic ic-down" aria-hidden="true" />
                  {busy === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={cal.connected ? sync : connect}
                  disabled={busy !== '' || cal.status === 'loading' || (cal.connected && data.exams.length === 0)}
                  title={
                    cal.connected
                      ? synced
                        ? `Added ${formatDateTime(synced.syncedAt)}. Adding again replaces those events.`
                        : 'Adds one event for each of these exams.'
                      : "You sign in on Google's own page."
                  }
                >
                  <i className="ic ic-cal" aria-hidden="true" />
                  {cal.status === 'loading'
                    ? 'Checking Google…'
                    : busy === 'connect'
                      ? 'Opening Google…'
                      : busy === 'sync'
                        ? 'Adding…'
                        : !cal.connected
                          ? 'Connect Google Calendar'
                          : synced
                            ? 'Add again to Google'
                            : 'Add to Google Calendar'}
                </button>
                {outdated && <small className="me-out">The timetable changed: add again.</small>}
              </div>
            )
          }
        />
        {body}
      </div>
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
