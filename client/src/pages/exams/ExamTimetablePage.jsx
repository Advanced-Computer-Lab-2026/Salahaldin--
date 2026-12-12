import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import StepHead from '../../components/ui/StepHead.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamTimetablePage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { range12 } from '../../utils/appointments.js';
import { STATUS_CHIP, periodName } from '../../utils/examPeriods.js';
import { saveFile } from '../../utils/saveFile.js';

// Exam timetabling, screen 3 (Administrator, Coordinator): one exam period's timetable, laid out like the printed
// schedules: a block per exam day (holidays as labelled empty days), the daily sessions across the top with their
// label ("Final Exam", "Second chance MT"), and in each cell one card per exam: "<code> <course name>", then its
// groups in short form ("CS & DMET · Sem 3"). In a Winter or Spring Final every placed final also shows its
// second-chance midterm: same day, the paired session, its rooms. Nobody is listed for it, so it has no head count.
// The major / semester filter gives the per-semester sheets; it works on the loaded timetable with the same rule as
// the server (an exam shows when one of its groups matches), and the PDF download sends it to the server.
// Coordinator: three steps, like the exam period form: 1 Generate, 2 Arrange the exams (drag any exam to any session,
// or pick it and press Move here; each move is saved at once, with confirm, so nothing is refused), 3 Publish.
// Also Edit, and mark a course as having no exam.
// Administrator: view and download only. Both see an exam's move history.
//   /admin/exams/periods/:periodId   ·   /coordinator/exams/:periodId

const VIEWERS = {
  coordinator: { segment: 'COORDINATOR', list: '/coordinator/exams', canManage: true, canMove: true },
  administrator: { segment: 'ADMINISTRATOR', list: '/admin/exams/periods', canManage: false, canMove: false }
};
const MAJORS = [
  { value: 'CS', label: 'Computer Science' },
  { value: 'DMET', label: 'Digital Media Engineering' }
];
const STEPS = ['Generate', 'Arrange the exams', 'Publish'];
// Moves made on the timetable: the server keeps a reason with every move (the exam's history shows it).
const MOVE_REASON = 'Moved by hand on the timetable';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const seats = (n) => Number(n || 0).toLocaleString('en-US');
const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
// The Saturday that starts a date's week (the week runs Saturday to Friday), as YYYY-MM-DD.
const weekOf = (date) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));
  return d.toISOString().slice(0, 10);
};
// The same rule as the server's filter: no filter, or one of the item's groups matches both parts that are set.
const matches = (groups, { major, semester }) =>
  (!major && !semester) || groups.some((g) => (!major || g.major === major) && (!semester || g.semester === semester));
const shownGroups = (groups, filter) => (filter.major || filter.semester ? groups.filter((g) => matches([g], filter)) : groups);
const roomCodes = (rooms) =>
  rooms
    .map((r) => r.room?.code)
    .filter(Boolean)
    .join(', ');

// Groups in short form, majors that share a semester together: "CS & DMET · Sem 3", "CS · Sem 1 | DMET · Sem 2".
const shortGroups = (groups) => {
  const bySemester = new Map();
  groups.forEach((g) => bySemester.set(g.semester, [...(bySemester.get(g.semester) || []), g.major]));
  return [...bySemester]
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([semester, majors]) => `${majors.join(' & ')} · Sem ${semester}`)
    .join(' | ');
};

// The course once (code in bold, then its name), and the groups that sit it on one short line under it.
// Hovering shows the groups' full names.
function ExamLines({ item, filter }) {
  const groups = shownGroups(item.groups, filter);
  return (
    <>
      <span className="et-line">
        <b className="et-code">{item.course?.courseCode}</b> {item.course?.courseName}
      </span>
      {groups.length > 0 && (
        <span className="et-groups" title={groups.map((g) => g.label).join(', ')}>
          {shortGroups(groups)}
        </span>
      )}
    </>
  );
}

export default function ExamTimetablePage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const { periodId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [selected, setSelected] = useState(null); // { item, date, session } or { unplaced } / { noExam }
  const [dialog, setDialog] = useState(null); // 'generate' | 'publish'
  const [keepPinned, setKeepPinned] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [needsConfirm, setNeedsConfirm] = useState(''); // the server's 409 reason, to send again with confirm
  const [downloading, setDownloading] = useState(false);
  const [step, setStep] = useState(null); // the Coordinator's step, set once the timetable loads
  const [picked, setPicked] = useState(null); // the exam being moved: { examId, code, name, from, day, item }
  const [dropKey, setDropKey] = useState(''); // the session an exam is dragged over
  const [moving, setMoving] = useState(false);
  const [week, setWeek] = useState(0); // the week of the timetable on screen

  const filter = useMemo(() => {
    const major = MAJORS.some((m) => m.value === params.get('major')) ? params.get('major') : '';
    const semester = Number(params.get('semester'));
    return { major, semester: semester >= 1 && semester <= 12 ? semester : 0 };
  }, [params]);

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state, location.search, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setView((prev) => (prev.status === 'ready' ? prev : { status: 'loading', data: null, error: null }));
    examPeriodsApi
      .timetable(periodId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => err.name !== 'AbortError' && setView({ status: 'error', data: null, error: err }));
    return () => controller.abort();
  }, [periodId, reloadKey]);

  const data = view.data;
  const period = data?.period;
  const reload = () => setReloadKey((k) => k + 1);
  // A Published timetable is final: nobody can edit, generate, move or mark exams any more, so the Coordinator reads it
  // like the Administrator does.
  const locked = period?.status === 'Published';
  const canEdit = viewer.canManage && !locked;
  const canMove = viewer.canMove && !locked;

  // Open on Generate while nothing is placed, otherwise on Arrange.
  useEffect(() => {
    if (step === null && period) setStep(period.status === 'Draft' ? 0 : 1);
  }, [step, period]);
  const goStep = (n) => {
    setPicked(null);
    setActionError('');
    setStep(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  useEffect(() => {
    if (!picked) return undefined;
    const onKey = (e) => e.key === 'Escape' && !moving && setPicked(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picked, moving]);

  const openDetails = (item, date, session) => {
    setActionError('');
    setNeedsConfirm('');
    setSelected({ item, date, session });
  };
  const pickItem = (item, day, session) =>
    setPicked({ examId: item.examId, code: item.course?.courseCode, name: item.course?.courseName, from: { date: day.date, session }, day, item });
  const pickUnplaced = (u) => setPicked({ examId: u._id, code: u.course?.courseCode, name: u.course?.courseName, from: null, day: null, item: null });

  // Move the picked exam to a session. confirm: true, so a move that adds a clash is still made: the clash report
  // shows it afterwards.
  const moveTo = async (day, session) => {
    if (!picked || moving) return;
    if (picked.from && picked.from.date === day.date && picked.from.session === session) {
      setPicked(null);
      return;
    }
    const what = picked;
    setMoving(true);
    setActionError('');
    try {
      await examPeriodsApi.move(periodId, what.examId, { date: day.date, session, reason: MOVE_REASON, confirm: true });
      const ses = period.sessions[session];
      setToast(
        `${what.code} ${what.from ? 'moved' : 'placed'} on ${day.weekday} ${dayText(day.date)}, ${range12(ses?.startTime, ses?.endTime)}.`
      );
      setPicked(null);
      reload();
    } catch (err) {
      setActionError(`${what.code} could not be moved. ${err.message}`);
    } finally {
      setMoving(false);
    }
  };
  const reportTo = (type) => `${viewer.list}/${periodId}/clashes${type ? `?type=${type}` : ''}`;
  // Screen 5: an exam's move page (Coordinator) and its history (both). Back comes here, with the filter kept.
  const examTo = (examId, page) => `${viewer.list}/${periodId}/exams/${examId}/${page}`;
  const backHere = { back: `${location.pathname}${location.search}` };

  // ?exam=<id> (from the clash report): show that exam. A placed exam opens its details; an unplaced one is brought into
  // view in the Unplaced list. The parameter is then dropped, so a reload does not open it again.
  const moveExam = params.get('move');
  const focusExam = params.get('exam') || moveExam;
  useEffect(() => {
    if (!focusExam || !data) return;
    // The Coordinator sees the timetable on step 2: go there first, then look for the exam.
    if (canEdit && step !== 1) {
      if (step !== null) setStep(1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete('exam');
    next.delete('move');
    setParams(next, { replace: true });
    for (const d of data.days) {
      for (const s of d.sessions) {
        const item = s.items.find((i) => i.examId === focusExam && i.type === 'Exam');
        if (item) {
          setWeek(Math.max(weekOfDate(d.date), 0));
          if (moveExam && canMove) pickItem(item, d, s.session);
          else setSelected({ item, date: d, session: s.session });
          setTimeout(() => document.querySelector(`[data-exam="${focusExam}"]`)?.scrollIntoView({ block: 'center', inline: 'center' }), 0);
          return;
        }
      }
    }
    const waiting = data.unplaced.find((u) => u._id === focusExam);
    if (waiting && moveExam && canMove) {
      pickUnplaced(waiting);
      setTimeout(() => document.querySelector(`[data-unplaced="${focusExam}"]`)?.scrollIntoView({ block: 'center' }), 0);
      return;
    }
    const row = document.querySelector(`[data-unplaced="${focusExam}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.classList.add('et-flash');
    } else setToast('That exam is not on the timetable any more.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusExam, data, step]);

  // The timetable a week at a time: the period's days grouped by week, Saturday to Friday.
  const weeks = useMemo(() => {
    const list = [];
    data?.days.forEach((d) => {
      const start = weekOf(d.date);
      if (list.at(-1)?.start !== start) list.push({ start, days: [] });
      list.at(-1).days.push(d);
    });
    return list;
  }, [data]);
  const weekAt = Math.min(week, Math.max(weeks.length - 1, 0));
  const shownWeek = weeks[weekAt];
  const weekOfDate = (date) => weeks.findIndex((w) => w.days.some((d) => d.date === date));

  // The semesters that have exams in this period, for the filter.
  const semesters = useMemo(() => {
    const set = new Set();
    data?.days.forEach((d) =>
      d.sessions.forEach((s) => s.items.forEach((i) => i.groups.forEach((g) => (!filter.major || g.major === filter.major) && set.add(g.semester))))
    );
    data?.unplaced.forEach((u) => u.groups.forEach((g) => set.add(g.semester)));
    return [...set].sort((a, b) => a - b);
  }, [data, filter.major]);
  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, String(value));
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const filtered = Boolean(filter.major || filter.semester);
  const examCount = data
    ? data.days.reduce((n, d) => n + d.sessions.reduce((m, s) => m + s.items.filter((i) => i.type === 'Exam' && matches(i.groups, filter)).length, 0), 0)
    : 0;
  // The term has no published course offerings: a period gets one exam per offering, so there is nothing to generate.
  const noExams = Boolean(data) && !period?.publishedOfferings;
  const termName = period?.academicTerm?.label || 'This term';

  const download = async () => {
    setDownloading(true);
    setActionError('');
    try {
      const blob = await examPeriodsApi.downloadTimetable(periodId, { major: filter.major, semester: filter.semester || '' });
      const part = [filter.major, filter.semester && `sem${filter.semester}`].filter(Boolean).join('-');
      saveFile(blob, `exam-timetable-${period.academicTerm.season}-${period.academicTerm.year}-${period.kind}${part ? `-${part}` : ''}.pdf`.toLowerCase());
      setToast(`The ${filtered ? 'filtered ' : ''}timetable was downloaded as a PDF.`);
    } catch (err) {
      setActionError(`The PDF could not be made. ${err.message}`);
    } finally {
      setDownloading(false);
    }
  };

  const openDialog = (which) => {
    setActionError('');
    setNeedsConfirm('');
    setKeepPinned(true);
    setDialog(which);
  };

  const run = async (which, confirm) => {
    setBusy(true);
    setActionError('');
    try {
      if (which === 'generate') {
        const { stats } = await examPeriodsApi.generate(periodId, { keepPinned, ...(confirm ? { confirm: true } : {}) });
        setToast(
          stats.placed === 0 && !stats.unplaced
            ? `Nothing to place: ${termName} has no published course offerings, so this period has no exams yet.`
            : `Timetable generated: ${plural(stats.placed, 'exam', 'exams')} placed${stats.unplaced ? `, ${stats.unplaced} unplaced` : ''}${stats.clashes ? `, ${plural(stats.clashes, 'clash', 'clashes')}` : ', no clashes'}${
                stats.pinnedKept ? `; ${stats.pinnedKept} moved by a coordinator kept in place` : ''
              }.`
        );
      } else {
        const { notified, period: published } = await examPeriodsApi.publish(periodId, confirm ? { confirm: true } : {});
        // Done: back to the exam periods, which shows this message.
        navigate(viewer.list, {
          state: { toast: `${periodName(period)} published as V${published?.revision ?? ''}. ${plural(notified, 'student was', 'students were')} notified.` }
        });
        return;
      }
      setDialog(null);
      setNeedsConfirm('');
      if (which === 'generate') setStep(1);
      reload();
    } catch (err) {
      if (err.status === 409 && !confirm && /confirm: true/.test(err.message)) setNeedsConfirm(err.message.replace(/ Send confirm: true[^.]*\./, ''));
      else setActionError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Coordinator: a course with no exam (a bachelor project), or back to needing one.
  const setExamStatus = async (examId, status, confirm = false) => {
    setBusy(true);
    setActionError('');
    try {
      await examPeriodsApi.setExamStatus(periodId, examId, { status, ...(confirm ? { confirm: true } : {}) });
      setSelected(null);
      setPicked((p) => (p?.examId === examId ? null : p));
      setNeedsConfirm('');
      setToast(status === 'NoExam' ? 'Marked as having no exam. It is off the timetable.' : 'It needs an exam again: generate the timetable to place it.');
      reload();
    } catch (err) {
      if (err.status === 409 && !confirm && /confirm: true/.test(err.message)) setNeedsConfirm(err.message.replace(/ Send confirm: true[^.]*\./, ''));
      else setActionError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const notFound = view.status === 'error' && [400, 404].includes(view.error?.status);

  let body;
  if (notFound) {
    body = (
      <S3State
        title="Exam period not found"
        action={
          <button type="button" className="btn" onClick={() => navigate(viewer.list)}>
            Back to exam periods
          </button>
        }
      >
        This exam period does not exist, or the link is wrong. It may have been deleted.
      </S3State>
    );
  } else if (view.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={reload}>
            Try again
          </button>
        }
      >
        The timetable could not load. {view.error?.message}
      </S3State>
    );
  } else if (view.status === 'loading') {
    body = (
      <p className="px" role="status">
        Loading the timetable…
      </p>
    );
  } else {
    const sessions = period.sessions;
    // Arranging (the Coordinator's step 2): drag an exam to another session, or pick it and press Move here.
    const arranging = canMove && step === 1;

    const notices = noExams ? (
      <div className="notice" role="note">
        <i className="ic ic-warn" aria-hidden="true" />
        <span>
          <b>No exams yet.</b> {termName} has no published course offerings.
        </span>
      </div>
    ) : locked && viewer.canManage ? (
      <div className="notice" role="note">
        <i className="ic ic-check" aria-hidden="true" />
        <span>
          <b>Published as V{period.revision}.</b> Students see this timetable, so it can't change any more.
        </span>
      </div>
    ) : (
      period.status === 'Draft' &&
      !viewer.canManage && (
        <div className="notice" role="note">
          <i className="ic ic-warn" aria-hidden="true" />
          The Coordinator has not generated this timetable yet.
        </div>
      )
    );
    const errorBox = actionError && !dialog && !selected && (
      <div className="alert" role="alert">
        <i className="ic ic-warn lg" aria-hidden="true" />
        <span>{actionError}</span>
      </div>
    );

    const grid = (
      <section className="win" aria-labelledby="et-grid">
        <div className="win-t wt">
          <span className="t" id="et-grid">
            Timetable
          </span>
        </div>
        <div className="et-bar">
          <div className="field">
            <label htmlFor="et-major">Major</label>
            <select id="et-major" value={filter.major} onChange={(e) => setFilter('major', e.target.value)}>
              <option value="">Every major</option>
              {MAJORS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="et-sem">Semester</label>
            <select id="et-sem" value={filter.semester || ''} onChange={(e) => setFilter('semester', e.target.value)}>
              <option value="">Every semester</option>
              {semesters.map((n) => (
                <option key={n} value={n}>
                  Semester {n}
                </option>
              ))}
            </select>
          </div>
          <span className="sp" />
          <span className="cap" aria-live="polite">
            <span>
              {plural(examCount, 'exam', 'exams')} on {plural(data.days.filter((d) => !d.holiday).length, 'day', 'days')}
              {filtered ? ' for this filter' : ''}
            </span>
          </span>
          {filtered && (
            <button type="button" className="btn sm" onClick={() => setParams({}, { replace: true })}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear filter
            </button>
          )}
        </div>

        {weeks.length > 0 && (
          <div className="et-weeks">
            <button
              type="button"
              className="btn sm"
              onClick={() => setWeek(weekAt - 1)}
              onDragEnter={() => weekAt > 0 && setWeek(weekAt - 1)}
              disabled={weekAt === 0}
              aria-label="Previous week"
            >
              <i className="ic ic-left" aria-hidden="true" />
              Previous week
            </button>
            <span className="et-wk" aria-live="polite">
              <b>
                Week {weekAt + 1} of {weeks.length}
              </b>
              <span>
                {dayText(shownWeek.days[0].date)} to {dayText(shownWeek.days.at(-1).date)}
              </span>
            </span>
            <button
              type="button"
              className="btn sm"
              onClick={() => setWeek(weekAt + 1)}
              onDragEnter={() => weekAt < weeks.length - 1 && setWeek(weekAt + 1)}
              disabled={weekAt >= weeks.length - 1}
              aria-label="Next week"
            >
              Next week
              <i className="ic ic-fwd" aria-hidden="true" />
            </button>
          </div>
        )}

        {arranging &&
          (picked ? (
            <div className="et-movebar" role="status">
              <span>
                <b>
                  Moving {picked.code} {picked.name}
                </b>
                {moving ? ' · saving…' : ': drop it on any session, or press Move here in one.'}
              </span>
              <span className="sp" />
              {picked.item && (
                <button type="button" className="btn sm" onClick={() => openDetails(picked.item, picked.day, picked.from.session)} disabled={moving}>
                  Details
                </button>
              )}
              <button type="button" className="btn sm" onClick={() => setPicked(null)} disabled={moving}>
                Cancel
              </button>
            </div>
          ) : (
            <p className="et-hint">
              Drag any exam, or click it and press Move here, to move it.
            </p>
          ))}

        {arranging && data.unplaced.length > 0 && (
          <div className="et-unplaced" role="group" aria-label={`Not placed, ${data.unplaced.length}`}>
            <b className="px">Not placed · {data.unplaced.length}</b>
            <div className="et-unplaced-list">
              {data.unplaced
                .filter((u) => matches(u.groups, filter))
                .map((u) => {
                  const isPicked = picked?.examId === u._id;
                  return (
                    <button
                      type="button"
                      key={u._id}
                      data-unplaced={u._id}
                      draggable={!moving}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', u._id);
                        pickUnplaced(u);
                      }}
                      onDragEnd={() => setDropKey('')}
                      className={`et-item drag${isPicked ? ' picked' : ''}`}
                      onClick={() => (isPicked ? setPicked(null) : pickUnplaced(u))}
                      aria-pressed={isPicked}
                      title={u.unplacedReason || undefined}
                    >
                      <ExamLines item={u} filter={filter} />
                      <span className="et-meta">
                        {plural(u.studentCount, 'student', 'students')}
                        {u.unplacedReason ? ` · ${u.unplacedReason}` : ''}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* A week: the days across the top, the daily sessions down the side. It fits the page, so no scrolling. */}
        <div
          className="et-grid wkv"
          style={{ '--days': shownWeek?.days.length || 1 }}
          role="table"
          aria-label={`${periodName(period)} exam timetable, week ${weekAt + 1}`}
        >
          <div className="et-row" role="row">
            <div className="et-corner" role="columnheader" style={{ gridColumn: 1, gridRow: 1 }}>
              Session
            </div>
            {(shownWeek?.days || []).map((d, di) => (
              <div key={d.date} className={`et-dh${d.holiday ? ' hol' : ''}`} role="columnheader" style={{ gridColumn: di + 2, gridRow: 1 }}>
                <b>{d.weekday}</b>
                <span>{dayText(d.date)}</span>
              </div>
            ))}
          </div>
          {sessions.map((ses, si) => (
            <div key={si} className="et-row" role="row">
              <div className={`et-sh${ses.kind === 'SecondChance' ? ' sc' : ''}`} role="rowheader" style={{ gridColumn: 1, gridRow: si + 2 }}>
                <b>
                  {range12(ses.startTime, ses.endTime)}
                </b>
                <span>{ses.label}</span>
              </div>
              {(shownWeek?.days || []).map((d, di) => {
                // A holiday is one cell down the whole day.
                if (d.holiday)
                  return si === 0 ? (
                    <div key={d.date} className="et-holiday" role="cell" style={{ gridColumn: di + 2, gridRow: `2 / span ${sessions.length}` }}>
                      <i className="ic ic-no" aria-hidden="true" />
                      {d.holiday}: no exams
                    </div>
                  ) : null;
                const s = d.sessions.find((x) => x.session === si);
                if (!s) return null;
                const items = s.items.filter((i) => matches(i.groups, filter));
                const key = `${d.date}|${s.session}`;
                const here = picked?.from && picked.from.date === d.date && picked.from.session === s.session;
                const target = arranging && picked && !here;
                return (
                  <div
                    key={d.date}
                    style={{ gridColumn: di + 2, gridRow: si + 2 }}
                    className={`et-cell${s.kind === 'SecondChance' ? ' sc' : ''}${target ? ' drop' : ''}${dropKey === key ? ' over' : ''}`}
                    role="cell"
                    onDragOver={
                      target
                        ? (e) => {
                            e.preventDefault();
                            if (dropKey !== key) setDropKey(key);
                          }
                        : undefined
                    }
                    onDragLeave={target ? () => setDropKey((k) => (k === key ? '' : k)) : undefined}
                    onDrop={
                      target
                        ? (e) => {
                            e.preventDefault();
                            setDropKey('');
                            moveTo(d, s.session);
                          }
                        : undefined
                    }
                  >
                    {items.map((item) => {
                      const canDrag = arranging && item.type === 'Exam' && !moving;
                      const isPicked = picked?.examId === item.examId && item.type === 'Exam';
                      return (
                        <button
                          type="button"
                          key={`${item.type}-${item.examId}`}
                          data-exam={item.type === 'Exam' ? item.examId : undefined}
                          draggable={canDrag}
                          onDragStart={
                            canDrag
                              ? (e) => {
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', item.examId);
                                  pickItem(item, d, s.session);
                                }
                              : undefined
                          }
                          onDragEnd={canDrag ? () => setDropKey('') : undefined}
                          className={`et-item${item.type === 'SecondChance' ? ' sc' : ''}${item.issues?.clashes ? ' bad' : ''}${canDrag ? ' drag' : ''}${isPicked ? ' picked' : ''}`}
                          onClick={() => {
                            if (!arranging || item.type !== 'Exam') {
                              openDetails(item, d, s.session);
                              return;
                            }
                            if (isPicked) setPicked(null);
                            else pickItem(item, d, s.session);
                          }}
                          aria-pressed={arranging && item.type === 'Exam' ? isPicked : undefined}
                          title={item.type === 'SecondChance' ? `${item.course?.courseCode} ${item.course?.courseName || ''}: second-chance midterm${item.rooms.length ? `, ${roomCodes(item.rooms)}` : ''}` : undefined}
                          aria-label={`${item.course?.courseCode} ${item.type === 'SecondChance' ? 'second-chance midterm, for students who missed the midterm' : `exam, ${plural(item.studentCount, 'student', 'students')}`}: ${
                            arranging && item.type === 'Exam' ? (isPicked ? 'picked, choose a session' : 'pick it to move it') : 'details'
                          }`}
                        >
                          {item.type === 'SecondChance' ? (
                            // A second-chance midterm is a one-line card: code and name (the session row says what it is).
                            <span className="et-sc-line">
                              <b className="et-code">{item.course?.courseCode}</b> {item.course?.courseName}
                            </span>
                          ) : (
                            <>
                              <ExamLines item={item} filter={filter} />
                              <span className="et-meta">
                                {plural(item.studentCount, 'student', 'students')}
                                {item.rooms.length > 0 && ` · ${roomCodes(item.rooms)}`}
                              </span>
                              <span className="et-tags">
                                {item.pinned && <span className="chip">Moved</span>}
                                {item.issues?.clashes > 0 && <span className="chip red">{plural(item.issues.clashes, 'clash', 'clashes')}</span>}
                              </span>
                            </>
                          )}
                        </button>
                      );
                    })}
                    {target && (
                      <button type="button" className="btn sm et-here" onClick={() => moveTo(d, s.session)} disabled={moving}>
                        Move here
                      </button>
                    )}
                    {s.kind === 'Exam' && (
                      <span className={`et-seats${s.seatsUsed > s.seatsAvailable ? ' bad' : ''}`}>
                        {seats(s.seatsUsed)} / {seats(s.seatsAvailable)} seats
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    );

    if (!canEdit) {
      // The Administrator, or a Published timetable: the timetable to read and download.
      body = (
        <>
          {notices}
          {errorBox}
          {grid}
        </>
      );
    } else {
      const at = step ?? 0;
      const placedAll = data.days.reduce((n, d) => n + d.sessions.reduce((m, s) => m + s.items.filter((i) => i.type === 'Exam').length, 0), 0);
      const generated = period.status !== 'Draft';
      const summary = [
        generated
          ? `${plural(placedAll, 'exam', 'exams')} placed${data.unplaced.length ? `, ${data.unplaced.length} unplaced` : ''}.`
          : 'Nothing is placed yet.',
        'Drag exams wherever you want them. Moves save at once.',
        'Publish so students see their exams. After that the timetable can’t change.'
      ][at];
      const stepReason = at === 0 && !generated ? 'Generate the timetable first.' : '';

      body = (
        <>
          {notices}
          {errorBox}
          <div className="win wz">
            <div className="wz-head">
              <StepHead at={at} total={STEPS.length} title={STEPS[at]} summary={summary} />
            </div>
            {at === 0 && (
              <div className="wz-body wz-solo">
                <div className="tf-sec">
                  <div />
                  <div className="col et-step">
                    <p className="u-m-0">
                      Generate places every exam in a session so that no student has two at once or more than {period.maxExamsPerDay} in a day, and gives each
                      exam rooms by seats. Afterwards you can move any exam to any session.
                    </p>
                    {generated && (
                      <p className="u-m-0">
                        It is generated: {plural(placedAll, 'exam is', 'exams are')} placed{data.unplaced.length ? ` and ${data.unplaced.length} unplaced` : ''}
                        . Generating again places them from scratch; you can keep the ones you moved.
                      </p>
                    )}
                    <div>
                      <button type="button" className={`btn${generated ? '' : ' pri'}`} onClick={() => openDialog('generate')} disabled={noExams}>
                        <i className="ic ic-grid" aria-hidden="true" />
                        {generated ? 'Generate again' : 'Generate'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {at === 2 && (
              <div className="wz-body wz-solo">
                <div className="tf-sec">
                  <div />
                  <div className="col et-step">
                    <p className="u-m-0">
                      Publishing notifies every student with an exam in this period and shows them their own exam schedule. Once published, the
                      timetable is locked: no more moves, edits or generating.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {at === 1 && grid}

          <div className="formbar">
            {at === 0 ? (
              <Link className="btn" to={viewer.list}>
                <i className="ic ic-left" aria-hidden="true" />
                Back to exam periods
              </Link>
            ) : (
              <button type="button" className="btn" onClick={() => goStep(at - 1)} aria-label={`Back to step ${at}, ${STEPS[at - 1]}`}>
                <i className="ic ic-left" aria-hidden="true" />
                Back
              </button>
            )}
            <span className="sp" />
            {at < STEPS.length - 1 ? (
              <button
                type="button"
                className="btn pri"
                onClick={() => goStep(at + 1)}
                disabled={Boolean(stepReason)}
                title={stepReason || undefined}
                aria-label={`Next: step ${at + 2}, ${STEPS[at + 1]}`}
              >
                Next
                <i className="ic ic-fwd" aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="btn pri" onClick={() => openDialog('publish')} disabled={period.status !== 'Generated'}>
                <i className="ic ic-up" aria-hidden="true" />
                Publish
              </button>
            )}
          </div>
        </>
      );
    }
  }

  // The exam a status change is about, from whichever list it was picked in.
  const statusTarget = selected?.unplaced || selected?.noExam || (selected?.item?.type === 'Exam' ? { _id: selected.item.examId, ...selected.item } : null);

  return (
    <Shell
      path={[viewer.segment, 'EXAMS', 'TIMETABLE']}
      backTo={viewer.list}
      help={
        canEdit
          ? 'Three steps: generate the timetable, move any exam wherever you want (drag it, or click it and press Move here), then publish. A published timetable can’t change.'
          : 'Each cell lists the exams of that session, one line per group. Pick an exam to see its rooms, issues and move history.'
      }
    >
      <div className="s3">
        <PageHead
          title={period ? `${periodName(period)} exams` : 'Exam timetable'}
          chip={
            period ? (
              <span className={`chip ${STATUS_CHIP[period.status] || ''}`.trim()}>
                {period.status}
                {period.status === 'Published' && period.revision ? ` · V${period.revision}` : ''}
              </span>
            ) : undefined
          }
          subtitle={
            period
              ? `${dayText(period.startDate)} to ${dayText(period.endDate)} · at most ${period.maxExamsPerDay} per student per day`
              : 'One exam period’s timetable.'
          }
          actions={
            period && (
              <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
                {!viewer.canManage && (
                  <Link className="btn" to={reportTo()}>
                    <i className="ic ic-warn" aria-hidden="true" />
                    Clash report
                  </Link>
                )}
                <button type="button" className="btn" onClick={download} disabled={downloading}>
                  <i className="ic ic-down" aria-hidden="true" />
                  {downloading ? 'Preparing PDF…' : filtered ? 'Download this sheet' : 'Download PDF'}
                </button>
                {canEdit && (
                  <Link className="btn" to={`${viewer.list}/${periodId}/edit`} state={{ back: location.pathname }}>
                    <i className="ic ic-file" aria-hidden="true" />
                    Edit
                  </Link>
                )}
              </div>
            )
          }
        />
        {body}
      </div>

      {dialog === 'generate' && period && (
        <Modal
          title={period.status === 'Draft' ? 'Generate the timetable' : 'Generate the timetable again'}
          icon="grid"
          onClose={() => !busy && setDialog(null)}
          busy={busy}
        >
          <p className="u-m-0">
            Every exam is placed in a session so that no student has two at once or more than {period.maxExamsPerDay} in a day, and gets rooms by seats. Exams
            that cannot be placed are listed as unplaced.
          </p>
          {period.status !== 'Draft' && (
            <label className="et-check">
              <input type="checkbox" checked={keepPinned} onChange={(e) => setKeepPinned(e.target.checked)} />
              Keep the exams a coordinator moved where they are
            </label>
          )}
          {needsConfirm && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{needsConfirm}</span>
            </div>
          )}
          {actionError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setDialog(null)} disabled={busy} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={() => run('generate', Boolean(needsConfirm))} disabled={busy}>
              <i className="ic ic-grid" aria-hidden="true" />
              {busy ? 'Generating…' : needsConfirm ? 'Generate anyway' : 'Generate'}
            </button>
          </div>
        </Modal>
      )}

      {dialog === 'publish' && period && (
        <Modal title={`Publish ${periodName(period)} exams?`} icon="up" onClose={() => !busy && setDialog(null)} busy={busy}>
          <p className="u-m-0">
            Every student with an exam in this period is notified and sees their own exam schedule. After this the timetable can’t change any more.
          </p>
          {needsConfirm && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{needsConfirm}</span>
            </div>
          )}
          {actionError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setDialog(null)} disabled={busy} data-autofocus>
              Not yet
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={() => run('publish', Boolean(needsConfirm))} disabled={busy}>
              <i className="ic ic-up" aria-hidden="true" />
              {busy ? 'Publishing…' : needsConfirm ? 'Publish anyway' : 'Publish'}
            </button>
          </div>
        </Modal>
      )}

      {selected && period && (
        <Modal
          title={
            selected.item
              ? `${selected.item.course?.courseCode} ${selected.item.type === 'SecondChance' ? 'second-chance midterm' : 'exam'}`
              : selected.noExam
                ? 'Give it an exam again?'
                : 'Mark as having no exam?'
          }
          icon="file"
          onClose={() => !busy && setSelected(null)}
          busy={busy}
        >
          {selected.item && (
            <dl className="dl">
              <dt>Course</dt>
              <dd>
                {selected.item.course?.courseCode} {selected.item.course?.courseName}
              </dd>
              <dt>Groups</dt>
              <dd>{selected.item.groups.map((g) => g.label).join(', ') || '—'}</dd>
              <dt>When</dt>
              <dd>
                {selected.date.weekday} {dayText(selected.date.date)}, {range12(period.sessions[selected.session]?.startTime, period.sessions[selected.session]?.endTime)} ({period.sessions[selected.session]?.label})
              </dd>
              <dt>Students</dt>
              <dd>{selected.item.type === 'SecondChance' ? 'Anyone in the course who missed the midterm' : selected.item.studentCount}</dd>
              <dt>Rooms</dt>
              <dd>
                {selected.item.rooms.length
                  ? selected.item.rooms.map((r) => (selected.item.type === 'SecondChance' ? r.room?.code : `${r.room?.code} (${r.seats})`)).join(', ')
                  : 'None yet'}
              </dd>
              {selected.item.type === 'Exam' && (
                <>
                  <dt>Clashes</dt>
                  <dd>
                    {selected.item.issues?.clashes
                      ? plural(selected.item.issues.clashes, 'student has another exam at the same time', 'students have another exam at the same time')
                      : 'No clash'}
                  </dd>
                  {selected.item.pinned && (
                    <>
                      <dt>Moved</dt>
                      <dd>A coordinator moved it here; generating again keeps it.</dd>
                    </>
                  )}
                </>
              )}
            </dl>
          )}
          {(selected.unplaced || selected.noExam) && (
            <p className="u-m-0">
              <b>
                {statusTarget.course?.courseCode} {statusTarget.course?.courseName}
              </b>
              {selected.noExam
                ? ' goes back to needing an exam. It stays unplaced until the timetable is generated again.'
                : ' is taken off the timetable for good, like a bachelor project. Its students sit no exam for it.'}
            </p>
          )}
          {needsConfirm && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{needsConfirm}</span>
            </div>
          )}
          {actionError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}
          <div className="row wrap" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => setSelected(null)} disabled={busy} data-autofocus>
              Close
            </button>
            <span className="sp" />
            {selected.item && (
              <Link className="btn" to={examTo(selected.item.examId, 'history')} state={backHere}>
                <i className="ic ic-clock" aria-hidden="true" />
                History
              </Link>
            )}
            {/* An exam is moved on the timetable itself (step 2); a second-chance sitting moves with its final. */}
            {canMove && selected.item?.type === 'Exam' && (
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  const { item, date, session } = selected;
                  setSelected(null);
                  setStep(1);
                  pickItem(item, date, session);
                }}
              >
                <i className="ic ic-grid" aria-hidden="true" />
                Move
              </button>
            )}
            {canMove && selected.item?.type === 'SecondChance' && (
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set('move', selected.item.examId);
                  setSelected(null);
                  setParams(next, { replace: true });
                }}
              >
                <i className="ic ic-grid" aria-hidden="true" />
                Move its final
              </button>
            )}
            {canEdit && statusTarget && (
              <button
                type="button"
                className={`btn ${selected.noExam ? 'ok' : 'dan'}`}
                disabled={busy}
                onClick={() => setExamStatus(statusTarget._id, selected.noExam ? 'Unplaced' : 'NoExam', Boolean(needsConfirm))}
              >
                {busy ? 'Saving…' : selected.noExam ? 'It needs an exam' : needsConfirm ? 'Mark no exam anyway' : 'Mark as no exam'}
              </button>
            )}
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
