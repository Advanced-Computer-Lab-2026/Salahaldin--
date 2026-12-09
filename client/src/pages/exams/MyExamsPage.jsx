import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamClashesPage.css';
import './MyExamsPage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examSchedulesApi } from '../../services/examSchedulesApi.js';
import { saveFile } from '../../utils/saveFile.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';

// Exam timetabling, screen 7 (Normal and Advising Students): my own exams of the published exam timetable, by day:
// time, course, "Final exam" / "Second chance midterm", rooms, and my own warnings (two at once, too many in a day).
// Midterms / Finals switch (?kind=); without it the server shows the Final when published, else the Midterm. Before
// publishing the API answers 404, shown as an empty state. Download as a PDF, and add the sittings to Google Calendar
// (connecting the calendar itself stays on My schedule, req 116).
//   /student/exams   ·   /advising/exams

const VIEWERS = {
  normalStudent: { segment: 'STUDENT', schedule: '/student/schedule' },
  advisingStudent: { segment: 'ADVISING', schedule: '/advising/schedule' }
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

  const data = view.data; // kept while another kind loads
  const period = data?.period;
  const shownKind = period?.kind || kind || '';
  const filter = period ? { academicTerm: data.academicTerm._id, kind: period.kind } : { kind };

  // The sittings by day, and the next one from today.
  const days = useMemo(() => {
    const map = new Map();
    (data?.exams || []).forEach((e) => {
      if (!map.has(e.date)) map.set(e.date, { date: e.date, weekday: e.weekday, rows: [] });
      map.get(e.date).rows.push(e);
    });
    return [...map.values()];
  }, [data]);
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
              {next.date === today ? 'today' : daysBetween(today, next.date) === 1 ? 'tomorrow' : `in ${daysBetween(today, next.date)} days`} at {next.startTime}
            </p>
          )}
          {data.exams.length === 0 ? (
            <S3State title="No exams">You have no exams in this period.</S3State>
          ) : (
            days.map((d) => (
              <div key={d.date} className="me-day">
                <h3 className={`me-dh${d.date < today ? ' past' : ''}`}>
                  {d.weekday} {dayText(d.date)}
                  {d.rows.some((r) => r.flags.overloadDay) && <span className="chip amber">Too many exams</span>}
                </h3>
                <div className="tbl tt me">
                  <div className="tt-body">
                    {d.rows.map((e) => (
                      <div className={`tr${e.flags.clash ? ' me-bad' : ''}`} key={`${e.examId}-${e.type}`}>
                        <div className="tt-nm">
                          <b>
                            {e.startTime}–{e.endTime}
                          </b>
                        </div>
                        <div className="me-course">
                          <b>{e.course?.courseCode}</b> {e.course?.courseName}
                          <span className="et-tags">
                            <span className={`chip ${e.type === 'SecondChance' ? 'blue' : ''}`.trim()}>{e.label}</span>
                            {e.flags.clash && <span className="chip red">Same time as another exam</span>}
                          </span>
                        </div>
                        <div className="tt-dl">
                          <span className="tt-k">Rooms</span>
                          <div>{e.rooms.length ? e.rooms.join(', ') : 'Rooms not set yet'}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        <section className="win" aria-labelledby="me-cal">
          <div className="win-t wt">
            <span className="t" id="me-cal">
              Google Calendar
            </span>
          </div>
          <div className="me-calb">
            {cal.status === 'loading' ? (
              <p className="u-m-0">Checking your Google Calendar…</p>
            ) : cal.connected ? (
              <>
                <p className="u-m-0">
                  {synced
                    ? `Added ${formatDateTime(synced.syncedAt)}${synced.revision ? ` (version V${synced.revision})` : ''}. Adding again replaces those events.`
                    : 'Your calendar is connected. Add one event for each of these exams.'}
                  {outdated && <b> The timetable changed since: add them again to update your calendar.</b>}
                </p>
                <button type="button" className={`btn ${outdated || !synced ? 'pri' : ''}`.trim()} onClick={sync} disabled={busy !== '' || data.exams.length === 0}>
                  <i className="ic ic-cal" aria-hidden="true" />
                  {busy === 'sync' ? 'Adding…' : synced ? 'Add again' : 'Add to Google Calendar'}
                </button>
              </>
            ) : (
              <>
                <p className="u-m-0">Connect your Google Calendar on My schedule first, then come back here to add your exams.</p>
                <Link className="btn" to={viewer.schedule}>
                  <i className="ic ic-cal" aria-hidden="true" />
                  Connect on My schedule
                </Link>
              </>
            )}
          </div>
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
              <button type="button" className="btn" onClick={download} disabled={busy !== '' || data.exams.length === 0}>
                <i className="ic ic-down" aria-hidden="true" />
                {busy === 'pdf' ? 'Preparing PDF…' : 'Download PDF'}
              </button>
            )
          }
        />
        {body}
      </div>
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
