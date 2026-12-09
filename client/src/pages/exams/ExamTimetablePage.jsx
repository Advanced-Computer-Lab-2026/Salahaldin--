import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamTimetablePage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { STATUS_CHIP, hasSecondChance, periodName } from '../../utils/examPeriods.js';
import { saveFile } from '../../utils/saveFile.js';

// Exam timetabling, screen 3 (Administrator, Coordinator): one exam period's timetable, laid out like the printed
// schedules: a block per exam day (holidays as labelled empty days), the daily sessions across the top with their
// label ("Final Exam", "Second chance MT"), and in each cell one card per exam: "<code> <course name>", then its
// groups in short form ("CS & DMET · Sem 3").
// The major / semester filter gives the per-semester sheets; it works on the loaded timetable with the same rule as
// the server (an exam shows when one of its groups matches), and the PDF download sends it to the server.
// Coordinator: Edit, Generate, Publish, mark a course as having no exam, and move or place an exam (screen 5).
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
// type: the clash report list each count opens (screen 4).
const SUMMARY = [
  { key: 'clashes', type: 'clash', label: 'Clashes', hint: 'Students with two exams at once', hard: true },
  { key: 'overloads', type: 'overload', label: 'Over the daily limit', hint: 'Students with too many exams in a day', hard: true },
  { key: 'seatShortfalls', type: 'seats', label: 'Seat shortfalls', hint: 'Sessions with more students than seats', hard: true },
  { key: 'unplaced', type: 'unplaced', label: 'Unplaced', hint: 'Exams with no day yet', hard: true },
  { key: 'backToBack', type: 'backToBack', label: 'Back-to-back', hint: 'Students with exams in consecutive sessions', hard: false },
  { key: 'secondChanceLoad', type: 'secondChanceLoad', label: 'Second-chance load', hint: 'Days over the limit once second chances count', hard: false }
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const seats = (n) => Number(n || 0).toLocaleString('en-US');
const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
// The same rule as the server's filter: no filter, or one of the item's groups matches both parts that are set.
const matches = (groups, { major, semester }) =>
  (!major && !semester) || groups.some((g) => (!major || g.major === major) && (!semester || g.semester === semester));
const shownGroups = (groups, filter) => (filter.major || filter.semester ? groups.filter((g) => matches([g], filter)) : groups);
const roomCodes = (rooms) => rooms.map((r) => r.room?.code).filter(Boolean).join(', ');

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
  const reportTo = (type) => `${viewer.list}/${periodId}/clashes${type ? `?type=${type}` : ''}`;
  // Screen 5: an exam's move page (Coordinator) and its history (both). Back comes here, with the filter kept.
  const examTo = (examId, page) => `${viewer.list}/${periodId}/exams/${examId}/${page}`;
  const backHere = { back: `${location.pathname}${location.search}` };

  // ?exam=<id> (from the clash report): show that exam. A placed exam opens its details; an unplaced one is brought into
  // view in the Unplaced list. The parameter is then dropped, so a reload does not open it again.
  const focusExam = params.get('exam');
  useEffect(() => {
    if (!focusExam || !data) return;
    const next = new URLSearchParams(params);
    next.delete('exam');
    setParams(next, { replace: true });
    for (const d of data.days) {
      for (const s of d.sessions) {
        const item = s.items.find((i) => i.examId === focusExam && i.type === 'Exam');
        if (item) {
          setSelected({ item, date: d, session: s.session });
          setTimeout(() => document.querySelector(`[data-exam="${focusExam}"]`)?.scrollIntoView({ block: 'center', inline: 'center' }), 0);
          return;
        }
      }
    }
    const row = document.querySelector(`[data-unplaced="${focusExam}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.classList.add('et-flash');
    } else setToast('That exam is not on the timetable any more.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusExam, data]);

  // The semesters that have exams in this period, for the filter.
  const semesters = useMemo(() => {
    const set = new Set();
    data?.days.forEach((d) => d.sessions.forEach((s) => s.items.forEach((i) => i.groups.forEach((g) => (!filter.major || g.major === filter.major) && set.add(g.semester)))));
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
  const examCount = data ? data.days.reduce((n, d) => n + d.sessions.reduce((m, s) => m + s.items.filter((i) => i.type === 'Exam' && matches(i.groups, filter)).length, 0), 0) : 0;
  const unplaced = data ? data.unplaced.filter((u) => matches(u.groups, filter)) : [];
  const noExam = data ? data.noExam.filter((u) => matches(u.groups, filter)) : [];
  // No exam at all (placed, unplaced or marked no exam): the term has no published offerings, so there is nothing to place.
  const noExams = Boolean(data) && data.unplaced.length === 0 && data.noExam.length === 0 && data.days.every((d) => d.sessions.every((s) => !s.items.some((i) => i.type === 'Exam')));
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
        setToast(`Published as V${published?.revision ?? ''}. ${plural(notified, 'student was', 'students were')} notified.`);
      }
      setDialog(null);
      setNeedsConfirm('');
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
  const kpi = (key) => data?.summary?.[key] ?? 0;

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
    body = (
      <>
        {noExams ? (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            <span>
              <b>No exams to place.</b> {termName} has no published course offerings, and a period gets one exam per published offering.{' '}
              {viewer.canManage
                ? 'Once the Administrator publishes the term’s offerings, press Generate again: it adds their exams and places them.'
                : 'Publish the term’s offerings under Offerings, then the Coordinator generates the timetable again.'}
            </span>
          </div>
        ) : period.status === 'Draft' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            {viewer.canManage ? 'Nothing is placed yet. Generate the timetable to place every exam and give it rooms.' : 'The Coordinator has not generated this timetable yet.'}
          </div>
        )}
        {actionError && !dialog && !selected && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        <section className="win" aria-labelledby="et-sum">
          <div className="win-t wt">
            <span className="t" id="et-sum">
              Check
            </span>
          </div>
          {/* Each count opens the clash report on that list (screen 4). */}
          <div className="et-kpis">
            {SUMMARY.map((k) => (
              <Link
                key={k.key}
                to={reportTo(k.type)}
                className={`et-kpi et-kpi-link${kpi(k.key) > 0 ? (k.hard ? ' bad' : ' warn') : ''}`}
                aria-label={`${kpi(k.key)} ${k.label.toLowerCase()}: open the clash report`}
              >
                <b>{kpi(k.key)}</b>
                <span>{k.label}</span>
                <small>{k.hint}</small>
              </Link>
            ))}
          </div>
        </section>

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

          <div className="et-scroll" tabIndex={0} aria-label="Exam timetable, scrolls sideways on small screens">
            <div className="et-grid" style={{ '--sessions': sessions.length }} role="table" aria-label={`${periodName(period)} exam timetable`}>
              <div className="et-row et-head" role="row">
                <div className="et-day" role="columnheader">
                  Day
                </div>
                {sessions.map((s, i) => (
                  <div key={i} className={`et-sh${s.kind === 'SecondChance' ? ' sc' : ''}`} role="columnheader">
                    <b>
                      {s.startTime}–{s.endTime}
                    </b>
                    <span>{s.label}</span>
                  </div>
                ))}
              </div>
              {data.days.map((d) => (
                <div key={d.date} className={`et-row${d.holiday ? ' hol' : ''}`} role="row">
                  <div className="et-day" role="rowheader">
                    <b>{d.weekday}</b>
                    <span>{dayText(d.date)}</span>
                  </div>
                  {d.holiday ? (
                    <div className="et-holiday" role="cell">
                      <i className="ic ic-no" aria-hidden="true" />
                      {d.holiday}: no exams
                    </div>
                  ) : (
                    d.sessions.map((s) => {
                      const items = s.items.filter((i) => matches(i.groups, filter));
                      return (
                        <div key={s.session} className={`et-cell${s.kind === 'SecondChance' ? ' sc' : ''}`} role="cell">
                          {items.map((item) => (
                            <button
                              type="button"
                              key={`${item.type}-${item.examId}`}
                              data-exam={item.type === 'Exam' ? item.examId : undefined}
                              className={`et-item${item.type === 'SecondChance' ? ' sc' : ''}${item.issues?.clashes || item.issues?.overloads ? ' bad' : ''}`}
                              onClick={() => {
                                setActionError('');
                                setNeedsConfirm('');
                                setSelected({ item, date: d, session: s.session });
                              }}
                              aria-label={`${item.course?.courseCode} ${item.type === 'SecondChance' ? 'second-chance midterm' : 'exam'}, ${plural(item.studentCount, 'student', 'students')}: details`}
                            >
                              <ExamLines item={item} filter={filter} />
                              <span className="et-meta">
                                {plural(item.studentCount, 'student', 'students')}
                                {item.rooms.length > 0 && ` · ${roomCodes(item.rooms)}`}
                              </span>
                              <span className="et-tags">
                                {item.type === 'SecondChance' && <span className="chip blue">Second chance</span>}
                                {item.pinned && <span className="chip">Moved</span>}
                                {item.issues?.clashes > 0 && <span className="chip red">{plural(item.issues.clashes, 'clash', 'clashes')}</span>}
                                {item.issues?.overloads > 0 && <span className="chip amber">{item.issues.overloads} over limit</span>}
                              </span>
                            </button>
                          ))}
                          <span className={`et-seats${s.seatsUsed > s.seatsAvailable ? ' bad' : ''}`}>
                            {seats(s.seatsUsed)} / {seats(s.seatsAvailable)} seats
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="et-lists">
          <section className="win" aria-labelledby="et-unp">
            <div className="win-t wt">
              <span className="t" id="et-unp">
                Unplaced ({unplaced.length})
              </span>
            </div>
            <div className="win-b col">
              {unplaced.length === 0 ? (
                <p className="mut u-m-0">{period.status === 'Draft' ? 'Every exam waits for the first generation.' : 'Every exam has a day and a session.'}</p>
              ) : (
                unplaced.map((u) => (
                  <div key={u._id} className="et-li" data-unplaced={u._id}>
                    <div>
                      <ExamLines item={u} filter={filter} />
                      <span className="et-meta">
                        {plural(u.studentCount, 'student', 'students')}
                        {u.unplacedReason ? ` · ${u.unplacedReason}` : ''}
                      </span>
                    </div>
                    {viewer.canMove && (
                      <Link className="btn sm" to={examTo(u._id, 'move')} state={backHere}>
                        Place it
                      </Link>
                    )}
                    {viewer.canManage && (
                      <button type="button" className="btn sm" disabled={busy} onClick={() => setSelected({ unplaced: u })}>
                        No exam?
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
          <section className="win" aria-labelledby="et-nox">
            <div className="win-t wt">
              <span className="t" id="et-nox">
                No exam ({noExam.length})
              </span>
            </div>
            <div className="win-b col">
              {noExam.length === 0 ? (
                <p className="mut u-m-0">{viewer.canManage ? 'Every course has an exam. Mark a course without one (like a bachelor project) from its exam or the unplaced list.' : 'Every course has an exam.'}</p>
              ) : (
                noExam.map((u) => (
                  <div key={u._id} className="et-li">
                    <div>
                      <ExamLines item={u} filter={filter} />
                    </div>
                    {viewer.canManage && (
                      <button type="button" className="btn sm" disabled={busy} onClick={() => setSelected({ noExam: u })}>
                        Needs an exam
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </>
    );
  }

  // The exam a status change is about, from whichever list it was picked in.
  const statusTarget = selected?.unplaced || selected?.noExam || (selected?.item?.type === 'Exam' ? { _id: selected.item.examId, ...selected.item } : null);

  return (
    <Shell
      path={[viewer.segment, 'EXAMS', 'TIMETABLE']}
      backTo={viewer.list}
      help={
        viewer.canManage
          ? 'Generate places every exam and gives it rooms. Check the counts at the top, pick an exam to move it, then publish so students see their exams.'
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
          subtitle={period ? `${dayText(period.startDate)} to ${dayText(period.endDate)} · at most ${period.maxExamsPerDay} per student per day` : 'One exam period’s timetable.'}
          actions={
            period && (
              <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <Link className="btn" to={reportTo()}>
                  <i className="ic ic-warn" aria-hidden="true" />
                  Clash report
                </Link>
                <button type="button" className="btn" onClick={download} disabled={downloading}>
                  <i className="ic ic-down" aria-hidden="true" />
                  {downloading ? 'Preparing PDF…' : filtered ? 'Download this sheet' : 'Download PDF'}
                </button>
                {viewer.canManage && (
                  <>
                    <Link className="btn" to={`${viewer.list}/${periodId}/edit`} state={{ back: location.pathname }}>
                      <i className="ic ic-file" aria-hidden="true" />
                      Edit
                    </Link>
                    <button type="button" className="btn" onClick={() => openDialog('generate')}>
                      <i className="ic ic-grid" aria-hidden="true" />
                      {period.status === 'Draft' ? 'Generate' : 'Generate again'}
                    </button>
                    <button type="button" className="btn pri" onClick={() => openDialog('publish')} disabled={period.status !== 'Generated'}>
                      <i className="ic ic-up" aria-hidden="true" />
                      {period.status === 'Published' ? 'Published' : 'Publish'}
                    </button>
                  </>
                )}
              </div>
            )
          }
        />
        {body}
      </div>

      {dialog === 'generate' && period && (
        <Modal title={period.status === 'Draft' ? 'Generate the timetable' : 'Generate the timetable again'} icon="grid" onClose={() => !busy && setDialog(null)} busy={busy}>
          <p className="u-m-0">
            {noExams && (
              <b>
                {termName} has no published course offerings yet, so there are no exams to place.{' '}
              </b>
            )}
            Every exam is placed in a session so that no student has two at once or more than {period.maxExamsPerDay} in a day, and gets rooms by seats. Exams that cannot be placed are listed as
            unplaced.
          </p>
          {period.status !== 'Draft' && (
            <label className="et-check">
              <input type="checkbox" checked={keepPinned} onChange={(e) => setKeepPinned(e.target.checked)} />
              Keep the exams a coordinator moved where they are
            </label>
          )}
          {period.status === 'Published' && <p className="u-m-0">This timetable is published: students already see it. It then needs publishing again.</p>}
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
            <button type="button" className="btn pri" onClick={() => run('generate', Boolean(needsConfirm) || period.status === 'Published')} disabled={busy}>
              <i className="ic ic-grid" aria-hidden="true" />
              {busy ? 'Generating…' : needsConfirm ? 'Generate anyway' : 'Generate'}
            </button>
          </div>
        </Modal>
      )}

      {dialog === 'publish' && period && (
        <Modal title={`Publish ${periodName(period)} exams?`} icon="up" onClose={() => !busy && setDialog(null)} busy={busy}>
          <p className="u-m-0">
            Every student with an exam in this period is notified and sees their own exam schedule. This becomes version V{(period.revision || 0) + 1}.
          </p>
          {kpi('clashes') + kpi('overloads') > 0 && (
            <p className="u-m-0">
              The timetable still has {plural(kpi('clashes'), 'clash', 'clashes')} and {kpi('overloads')} over the daily limit.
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
          title={selected.item ? `${selected.item.course?.courseCode} ${selected.item.type === 'SecondChance' ? 'second-chance midterm' : 'exam'}` : selected.noExam ? 'Give it an exam again?' : 'Mark as having no exam?'}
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
                {selected.date.weekday} {dayText(selected.date.date)}, {period.sessions[selected.session]?.startTime}–{period.sessions[selected.session]?.endTime} ({period.sessions[selected.session]?.label})
              </dd>
              <dt>Students</dt>
              <dd>{selected.item.studentCount}</dd>
              <dt>Rooms</dt>
              <dd>{selected.item.rooms.length ? selected.item.rooms.map((r) => `${r.room?.code} (${r.seats})`).join(', ') : 'None yet'}</dd>
              {selected.item.type === 'Exam' && (
                <>
                  <dt>Issues</dt>
                  <dd>
                    {selected.item.issues?.clashes || selected.item.issues?.overloads || selected.item.issues?.backToBack
                      ? [
                          selected.item.issues.clashes && plural(selected.item.issues.clashes, 'student has another exam at the same time', 'students have another exam at the same time'),
                          selected.item.issues.overloads && plural(selected.item.issues.overloads, 'student is over the daily limit', 'students are over the daily limit'),
                          selected.item.issues.backToBack && plural(selected.item.issues.backToBack, 'student has exams back to back', 'students have exams back to back')
                        ]
                          .filter(Boolean)
                          .join('; ')
                      : 'None'}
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
            {selected.item && hasSecondChance(period.academicTerm?.season, period.kind) && (
              <Link className="btn" to={examTo(selected.item.examId, 'second-chance')} state={backHere}>
                <i className="ic ic-users" aria-hidden="true" />
                Second chance
              </Link>
            )}
            {selected.item && (
              <Link className="btn" to={examTo(selected.item.examId, 'history')} state={backHere}>
                <i className="ic ic-clock" aria-hidden="true" />
                History
              </Link>
            )}
            {viewer.canMove && selected.item && (
              <Link className="btn pri" to={examTo(selected.item.examId, 'move')} state={backHere}>
                <i className="ic ic-grid" aria-hidden="true" />
                {selected.item.type === 'SecondChance' ? 'Move its final' : 'Move'}
              </Link>
            )}
            {viewer.canManage && statusTarget && (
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
