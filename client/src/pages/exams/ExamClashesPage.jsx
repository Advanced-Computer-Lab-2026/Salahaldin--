import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Pager from '../../components/s3/Pager.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamTimetablePage.css';
import './ExamClashesPage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { STATUS_CHIP, periodName } from '../../utils/examPeriods.js';

// Exam timetabling, screen 4 (Coordinator, Administrator): the clash report of one exam period, computed live from
// the current enrolments. Summary counts at the top (they are also the tabs), one list per kind of problem, a search
// over students and courses, and every exam in a row opens that exam on the timetable (where it can be moved, screen 5).
//   /admin/exams/periods/:periodId/clashes   ·   /coordinator/exams/:periodId/clashes   ·   ?type=&q=&page=&per=

const VIEWERS = {
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/exams/periods', canManage: true, canMove: false },
  coordinator: { segment: 'COORDINATOR', base: '/coordinator/exams', canManage: false, canMove: true }
};

// Each tab: the report list it shows, the summary count it uses, and how its problem reads.
const TYPES = [
  { key: 'clash', list: 'clashes', count: 'clashes', label: 'Clashes', hard: true, what: 'Students with two exams in the same session.' },
  { key: 'overload', list: 'overloads', count: 'overloads', label: 'Over the daily limit', hard: true, what: 'Students with more exams in one day than the period allows.' },
  { key: 'seats', list: 'seatShortfalls', count: 'seatShortfalls', label: 'Seat shortfalls', hard: true, what: 'Sessions with more students than active room seats.' },
  { key: 'unplaced', list: 'unplaced', count: 'unplaced', label: 'Unplaced', hard: true, what: 'Exams with no day and session.' },
  { key: 'backToBack', list: 'backToBack', count: 'backToBack', label: 'Back-to-back', hard: false, what: 'Students with exams in consecutive sessions of a day. Allowed, but best kept low.' },
  {
    key: 'secondChanceLoad',
    list: 'secondChanceLoad',
    count: 'secondChanceLoad',
    label: 'Second-chance load',
    hard: false,
    what: 'Students over the daily limit once their second-chance midterms count. Allowed, but heavy for them.'
  }
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (date) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];

export default function ExamClashesPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const { periodId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState({ status: 'loading', report: null, period: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedAt, setLoadedAt] = useState(null);

  // The report (every list at once, so the tabs switch instantly) and the period (its name and session times).
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setView((prev) => (prev.status === 'ready' ? { ...prev, status: 'refreshing' } : { status: 'loading', report: null, period: null, error: null }));
    Promise.all([examPeriodsApi.clashes(periodId, { signal }), examPeriodsApi.get(periodId, { signal })])
      .then(([report, period]) => {
        setView({ status: 'ready', report, period, error: null });
        setLoadedAt(new Date());
      })
      .catch((err) => err.name !== 'AbortError' && setView({ status: 'error', report: null, period: null, error: err }));
    return () => controller.abort();
  }, [periodId, reloadKey]);

  const { report, period } = view;
  const firstWithProblems = report ? TYPES.find((t) => (report.summary[t.count] ?? 0) > 0)?.key : null;
  const type = TYPES.find((t) => t.key === params.get('type'))?.key || firstWithProblems || 'clash';
  const tab = TYPES.find((t) => t.key === type);
  const q = (params.get('q') || '').trim();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const per = [10, 25, 50].includes(Number(params.get('per'))) ? Number(params.get('per')) : 10;

  const update = (changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, String(value)) : next.delete(key)));
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };

  const session = (i) => period?.sessions?.[i];
  const sessionText = (i) => (session(i) ? `${session(i).startTime}–${session(i).endTime}` : `session ${i + 1}`);
  // An exam in a row opens it on the timetable, with its details (and, for the Coordinator, its Move button).
  const examTo = (examId) => `${viewer.base}/${periodId}?exam=${examId}`;

  const rows = useMemo(() => {
    const list = report?.[tab.list] || [];
    if (!q) return list;
    const needle = q.toLowerCase();
    return list.filter((row) => {
      const text = [row.student?.fullName, row.student?.studentId, row.courseCode, ...(row.exams || row.sittings || []).map((e) => e.courseCode)].filter(Boolean).join(' ').toLowerCase();
      return text.includes(needle);
    });
  }, [report, tab, q]);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * per, cur * per);
  const searchable = !['seats'].includes(type);

  const examChips = (refs) =>
    refs.map((e, i) => (
      <Link key={`${e._id}-${e.type || ''}-${i}`} className={`chip ${e.type === 'SecondChance' ? 'blue' : ''} cr-ex`.trim()} to={examTo(e._id)} aria-label={`Open ${e.courseCode} on the timetable`}>
        {e.courseCode || 'Exam'}
        {e.type === 'SecondChance' ? ' (second chance)' : ''}
      </Link>
    ));

  const student = (s) => (
    <div className="tt-nm">
      <b>{s?.fullName || 'Unknown student'}</b>
      <span>{s?.studentId || 'No student ID'}</span>
    </div>
  );

  const renderRow = (row, i) => {
    if (type === 'unplaced') {
      return (
        <div className="tr" key={row._id}>
          <div className="tt-nm">
            <b>{row.courseCode}</b>
          </div>
          <div>{row.unplacedReason || 'Not placed yet: generate the timetable.'}</div>
          <div className="row wrap" style={{ gap: 6 }}>
            <Link className="btn sm" to={examTo(row._id)}>
              Open on the timetable
            </Link>
            {viewer.canMove && (
              <Link className="btn sm pri" to={`${viewer.base}/${periodId}/exams/${row._id}/move`} state={{ back: `/coordinator/exams/${periodId}/clashes?type=unplaced` }}>
                Place it
              </Link>
            )}
          </div>
        </div>
      );
    }
    if (type === 'seats') {
      return (
        <div className="tr" key={`${row.date}-${row.session}`}>
          <div className="tt-nm">
            <b>
              {weekday(row.date)} {dayText(row.date)}
            </b>
            <span>
              {sessionText(row.session)} {session(row.session)?.label ? `· ${session(row.session).label}` : ''}
            </span>
          </div>
          <div>
            {row.needed.toLocaleString('en-US')} students, {row.available.toLocaleString('en-US')} seats
          </div>
          <div>
            <span className="chip red">{(row.needed - row.available).toLocaleString('en-US')} short</span>
          </div>
        </div>
      );
    }
    return (
      <div className="tr" key={`${row.student?._id}-${row.date}-${row.session ?? ''}-${i}`}>
        {student(row.student)}
        <div className="tt-dl">
          <span className="tt-k">When</span>
          {weekday(row.date)} {dayText(row.date)}
          {type === 'clash' && <small className="cr-sub">{sessionText(row.session)}</small>}
        </div>
        <div className="cr-exams">{examChips(row.exams || row.sittings || [])}</div>
      </div>
    );
  };

  const headers =
    type === 'unplaced' ? ['Course', 'Why', ''] : type === 'seats' ? ['Session', 'Students and seats', 'Short by'] : ['Student', type === 'clash' ? 'Session' : 'Day', type === 'secondChanceLoad' ? 'Sittings' : 'Exams'];

  const notFound = view.status === 'error' && [400, 404].includes(view.error?.status);

  let body;
  if (notFound) {
    body = (
      <S3State
        title="Exam period not found"
        action={
          <button type="button" className="btn" onClick={() => navigate(viewer.base)}>
            Back to exam periods
          </button>
        }
      >
        This exam period does not exist, or the link is wrong.
      </S3State>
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
        The clash report could not load. {view.error?.message}
      </S3State>
    );
  } else if (view.status === 'loading') {
    body = (
      <p className="px" role="status">
        Checking the timetable…
      </p>
    );
  } else {
    const total = TYPES.filter((t) => t.hard).reduce((n, t) => n + (report.summary[t.count] ?? 0), 0);
    body = (
      <>
        {report.summary.rostersChangedSinceGeneration && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            Enrolments changed since the timetable was generated. These counts use the current enrolments
            {viewer.canManage ? '; generate again to place the exams by them.' : '; the Administrator can generate it again.'}
          </div>
        )}
        {period.status === 'Draft' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            Nothing is placed yet, so every exam is unplaced until the timetable is generated.
          </div>
        )}

        <section className="win" aria-labelledby="cr-sum">
          <div className="win-t wt">
            <span className="t" id="cr-sum">
              {total === 0 ? 'No hard problems' : `${plural(total, 'hard problem', 'hard problems')} to fix`}
            </span>
          </div>
          <div className="et-kpis" role="tablist" aria-label="Kind of problem">
            {TYPES.map((t) => {
              const n = report.summary[t.count] ?? 0;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={t.key === type}
                  className={`et-kpi cr-tab${n > 0 ? (t.hard ? ' bad' : ' warn') : ''}${t.key === type ? ' on' : ''}`}
                  onClick={() => update({ type: t.key, q: '' })}
                >
                  <b>{n}</b>
                  <span>{t.label}</span>
                  <small>{t.hard ? 'Must be fixed' : 'Allowed'}</small>
                </button>
              );
            })}
          </div>
        </section>

        <section className="win" aria-labelledby="cr-list" role="tabpanel">
          <div className="win-t wt">
            <span className="t" id="cr-list">
              {tab.label}
            </span>
          </div>
          <div className="cr-head">
            <p className="u-m-0">{tab.what}</p>
            {searchable && (
              <div className="ltb-q cr-q">
                <i className="ic ic-search" aria-hidden="true" />
                <label className="vh" htmlFor="cr-search">
                  Search by student name or ID, or course code
                </label>
                <input
                  id="cr-search"
                  type="search"
                  value={params.get('q') || ''}
                  onChange={(e) => update({ q: e.target.value })}
                  placeholder="Student name or ID, or course code"
                  autoComplete="off"
                />
              </div>
            )}
          </div>

          {rows.length === 0 ? (
            q ? (
              <S3State
                title="No matches"
                action={
                  <button type="button" className="btn" onClick={() => update({ q: '' })}>
                    Clear search
                  </button>
                }
              >
                Nothing in {tab.label.toLowerCase()} matches “{q}”.
              </S3State>
            ) : (
              <S3State title={tab.hard ? 'Nothing to fix here' : 'None'}>
                {type === 'unplaced' ? 'Every exam has a day and a session.' : type === 'seats' ? 'Every session has enough seats.' : `No student is affected.`}
              </S3State>
            )
          ) : (
            <div className={`tbl tt cr cr-${type}`}>
              <div className="th" role="row">
                {headers.map((h) => (
                  <span key={h}>{h}</span>
                ))}
              </div>
              <div className="tt-body">{shown.map(renderRow)}</div>
            </div>
          )}

          {rows.length > 0 && (
            <Pager
              total={rows.length}
              page={cur}
              per={per}
              onPage={(n) => update({ page: n > 1 ? n : '' }, true)}
              onPer={(n) => update({ per: n === 10 ? '' : n })}
            />
          )}
        </section>
      </>
    );
  }

  return (
    <Shell
      path={[viewer.segment, 'EXAMS', 'CLASH_REPORT']}
      backTo={`${viewer.base}/${periodId}`}
      help="Pick a count to see who is affected. Open an exam to see it on the timetable, where it can be moved."
    >
      <div className="s3">
        <PageHead
          title={period ? `${periodName(period)}: clash report` : 'Clash report'}
          chip={period ? <span className={`chip ${STATUS_CHIP[period.status] || ''}`.trim()}>{period.status}</span> : undefined}
          subtitle="Who is affected by each problem in this timetable, checked against the current enrolments."
          actions={
            report && (
              <div className="col" style={{ gap: 6, alignItems: 'flex-end' }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Link className="btn" to={`${viewer.base}/${periodId}`}>
                    <i className="ic ic-cal" aria-hidden="true" />
                    Timetable
                  </Link>
                  <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)} disabled={view.status === 'refreshing'}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    {view.status === 'refreshing' ? 'Checking…' : 'Check again'}
                  </button>
                </div>
                {loadedAt && <span className="help">Checked at {loadedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
              </div>
            )
          }
        />
        {body}
      </div>
    </Shell>
  );
}
