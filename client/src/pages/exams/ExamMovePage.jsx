import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamTimetablePage.css';
import './ExamClashesPage.css';
import './ExamMovePage.css';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { clock12, range12 } from '../../utils/appointments.js';
import { STATUS_CHIP, periodName } from '../../utils/examPeriods.js';
import ExamMoveHistory from './ExamMoveHistory.jsx';

// Exam timetabling, screen 5 (Coordinator): move one exam, or place an unplaced one by hand. Every exam session of the
// period is coloured by what the move would do (loaded once from the options endpoint): green clear, amber allowed but
// heavier for some students, red any clash or student over the daily limit there (new, or one that only swaps for
// another), or not enough seats. Picking one loads its detail
// with the students it hurts. A reason is required. A red move answers 409 first; "Move anyway" sends confirm: true.
// The exam's second-chance sitting moves with it. Its past moves are listed under the grid.
//   /coordinator/exams/:periodId/exams/:examId/move

const LIST = '/coordinator/exams';
const MAX_REASON = 200;
const REASON_ID = 'mv-reason';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const seats = (n) => Number(n || 0).toLocaleString('en-US');
const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (date) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
const keyOf = (date, session) => `${date}|${session}`;
const ISSUE = {
  clash: { label: 'Clash', chip: 'red' },
  overload: { label: 'Over the limit', chip: 'red' },
  backToBack: { label: 'Back to back', chip: 'amber' },
  secondChanceLoad: { label: 'Second-chance load', chip: 'amber' }
};

// Students who would still have a clash / be over the daily limit there without it counting as new: they already had
// one and the move only swaps it for another (clashes and overloads count everyone with the problem at that place;
// the new... counts only those whose problem grows). The server allows such a move without confirm, but it fixes nothing.
const stillClashing = (o) => (o.isCurrent ? 0 : Math.max(0, (o.clashes || 0) - (o.newClashes || 0)));
const stillOver = (o) => (o.isCurrent ? 0 : Math.max(0, (o.overloads || 0) - (o.newOverloads || 0)));

// bad: any clash or student over the limit there, or not enough seats (only new ones need "Move anyway").
// warn: only heavier days. ok: nothing.
const rate = (o) =>
  o.newClashes > 0 || o.newOverloads > 0 || stillClashing(o) > 0 || stillOver(o) > 0 || !o.roomFit
    ? 'bad'
    : o.newBackToBack > 0 || o.newSecondChanceLoad > 0
      ? 'warn'
      : 'ok';

// The short text in a grid cell.
function cellText(o) {
  if (o.isCurrent) return ['Here now', o.clashes ? plural(o.clashes, 'clash', 'clashes') : null];
  const lines = [];
  if (o.newClashes) lines.push(`${o.newClashes} would clash`);
  if (stillClashing(o)) lines.push(`${stillClashing(o)} still clash`);
  if (o.newOverloads) lines.push(`${o.newOverloads} over limit`);
  if (stillOver(o)) lines.push(`${stillOver(o)} still over limit`);
  if (!o.roomFit) lines.push('No seats');
  if (lines.length === 0 && o.newBackToBack) lines.push(`${o.newBackToBack} back to back`);
  if (lines.length === 0 && o.newSecondChanceLoad) lines.push(`${o.newSecondChanceLoad} second-chance load`);
  if (lines.length === 0) lines.push('Clear');
  if (o.resolvedClashes) lines.push(`fixes ${o.resolvedClashes}`);
  return lines;
}

// "12 students would now have two exams at once", and the rest, for the picked session.
function impactLines(o, exam, maxPerDay) {
  const bad = [];
  const soft = [];
  const good = [];
  if (o.newClashes) bad.push(`${plural(o.newClashes, 'student', 'students')} would now have two exams at once.`);
  if (stillClashing(o)) bad.push(`${plural(stillClashing(o), 'student', 'students')} would still have two exams at once there: the move swaps their clash for another one.`);
  if (o.newOverloads) bad.push(`${plural(o.newOverloads, 'student', 'students')} would have more than ${maxPerDay} exams that day.`);
  if (stillOver(o)) bad.push(`${plural(stillOver(o), 'student', 'students')} would still have more than ${maxPerDay} exams that day.`);
  if (o.seatsFree < 0) bad.push(`Not enough seats: ${seats(-o.seatsFree)} more students than free seats in that session.`);
  else if (!o.roomFit) bad.push('Not enough seats in the session its second-chance sitting would move to.');
  if (o.newBackToBack) soft.push(`${plural(o.newBackToBack, 'student', 'students')} would have exams back to back.`);
  if (o.newSecondChanceLoad) soft.push(`${plural(o.newSecondChanceLoad, 'student', 'students')} would have a heavy day once second-chance midterms count.`);
  if (o.resolvedClashes) good.push(`${plural(o.resolvedClashes, 'student', 'students')} would no longer have two exams at once.`);
  if (o.resolvedOverloads) good.push(`${plural(o.resolvedOverloads, 'student', 'students')} would no longer be over the daily limit.`);
  if (o.resolvedBackToBack) good.push(`${plural(o.resolvedBackToBack, 'student', 'students')} would no longer have exams back to back.`);
  if (o.roomFit) good.push(`Fits: ${seats(o.seatsFree)} seats left in that session after it.`);
  if (exam.secondChanceCount > 0) {
    good.push(
      o.secondChanceSession === null
        ? 'Its second-chance sitting has no paired session there.'
        : `Its second-chance sitting (${plural(exam.secondChanceCount, 'student', 'students')}) moves with it to the same day.`
    );
  }
  return { bad, soft, good };
}

export default function ExamMovePage() {
  const { periodId, examId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const timetableTo = `${LIST}/${periodId}`;
  const backTo = location.state?.back || timetableTo;
  const [view, setView] = useState({ status: 'loading', data: null, period: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [target, setTarget] = useState(null); // { date, session }
  const [preview, setPreview] = useState({ status: 'idle', data: null, error: null });
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [needsConfirm, setNeedsConfirm] = useState(''); // the server's 409 reason; the next press sends confirm
  const summaryRef = useRef(null);
  const panelRef = useRef(null);
  const unsaved = useUnsavedChanges({ reason: reason.trim() }, 'this move');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setView((prev) => (prev.status === 'ready' ? prev : { status: 'loading', data: null, period: null, error: null }));
    Promise.all([examPeriodsApi.moveOptions(periodId, examId, { signal }), examPeriodsApi.get(periodId, { signal })])
      .then(([data, period]) => setView({ status: 'ready', data, period, error: null }))
      .catch((err) => err.name !== 'AbortError' && setView({ status: 'error', data: null, period: null, error: err }));
    return () => controller.abort();
  }, [periodId, examId, reloadKey]);

  // The picked session in detail, with the students it hurts.
  useEffect(() => {
    if (!target) return undefined;
    const controller = new AbortController();
    setPreview({ status: 'loading', data: null, error: null });
    examPeriodsApi
      .previewMove(periodId, examId, target.date, target.session, { signal: controller.signal })
      .then((data) => setPreview({ status: 'ready', data, error: null }))
      .catch((err) => err.name !== 'AbortError' && setPreview({ status: 'error', data: null, error: err }));
    return () => controller.abort();
  }, [periodId, examId, target]);

  const { data, period } = view;
  const exam = data?.exam;

  // Rows: the exam days plus the holidays between them; columns: the Exam sessions.
  const grid = useMemo(() => {
    if (!data || !period) return null;
    const byKey = new Map(data.options.map((o) => [keyOf(o.date, o.session), o]));
    const holidays = new Map((period.excludedDates || []).map((h) => [h.date, h.label]));
    const dates = [...new Set([...data.options.map((o) => o.date), ...(period.excludedDates || []).filter((h) => weekday(h.date) !== 'Friday').map((h) => h.date)])].sort();
    const sessions = period.sessions.map((s, i) => ({ ...s, index: i })).filter((s) => s.kind === 'Exam');
    const counts = { ok: 0, warn: 0, bad: 0 };
    data.options.forEach((o) => !o.isCurrent && counts[rate(o)]++);
    return { byKey, holidays, dates, sessions, counts };
  }, [data, period]);

  const pick = (o) => {
    setTarget({ date: o.date, session: o.session });
    setNeedsConfirm('');
    setServerError('');
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const reasonText = reason.trim();
  const reasonError = tried && !reasonText ? 'Say why the exam moves, for the history and the students.' : '';
  const option = preview.data?.option || (target && grid?.byKey.get(keyOf(target.date, target.session)));
  const placing = exam?.status !== 'Scheduled';
  const when = (o) => `${o.weekday || weekday(o.date)} ${dayText(o.date)}, ${range12(o.startTime, o.endTime)}`;

  const submit = async (event) => {
    event.preventDefault();
    setTried(true);
    setServerError('');
    if (!target) return;
    if (!reasonText || reasonText.length > MAX_REASON) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setBusy(true);
    try {
      await examPeriodsApi.move(periodId, examId, { date: target.date, session: target.session, reason: reasonText, ...(needsConfirm ? { confirm: true } : {}) });
      const told = period.status === 'Published' ? ' Its students were notified.' : '';
      navigate(`${timetableTo}?exam=${examId}`, { state: { toast: `${exam.courseCode} ${placing ? 'placed on' : 'moved to'} ${when(option)}.${told}` } });
    } catch (err) {
      if (err.status === 409 && /confirm: true/.test(err.message)) {
        setNeedsConfirm(err.message.replace(/ Send confirm: true[^.]*\./, ''));
      } else if (err.status === 409) {
        setServerError(`${err.message} The options below were loaded again.`);
        setTarget(null);
        setReloadKey((k) => k + 1);
      } else {
        setServerError(err.message);
      }
      requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (view.status === 'error') {
    const missing = view.error?.status === 404;
    const noExam = view.error?.status === 400;
    body = (
      <S3State
        title={missing ? 'Exam not found' : noExam ? 'This exam cannot move' : undefined}
        mood={missing || noExam ? undefined : 'worried'}
        action={
          missing || noExam ? (
            <Link className="btn" to={timetableTo}>
              Back to the timetable
            </Link>
          ) : (
            <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </button>
          )
        }
      >
        {missing ? 'This exam or exam period does not exist, or the link is wrong.' : noExam ? view.error.message : `The move options could not load. ${view.error?.message}`}
      </S3State>
    );
  } else if (view.status === 'loading') {
    body = (
      <p className="px" role="status">
        Working out every place this exam could go…
      </p>
    );
  } else {
    const lines = option ? impactLines(option, exam, period.maxExamsPerDay) : null;
    const hard = option && rate(option) === 'bad';
    body = (
      <>
        {period.status === 'Published' && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            This timetable is published. Its students are notified of the move, and the timetable becomes a new version.
          </div>
        )}
        <ErrorSummary
          ref={summaryRef}
          fieldErrors={[
            ...(reasonError ? [{ id: REASON_ID, text: reasonError }] : []),
            ...(reasonText.length > MAX_REASON ? [{ id: REASON_ID, text: `Keep the reason to ${MAX_REASON} characters.` }] : [])
          ]}
          messages={[serverError]}
        />

        <section className="win" aria-labelledby="mv-grid">
          <div className="win-t wt">
            <span className="t" id="mv-grid">
              Where it can go
            </span>
          </div>
          <div className="mv-legend">
            <span>
              <i className="mv-sw ok" aria-hidden="true" />
              Clear ({grid.counts.ok})
            </span>
            <span>
              <i className="mv-sw warn" aria-hidden="true" />
              Heavier for some ({grid.counts.warn})
            </span>
            <span>
              <i className="mv-sw bad" aria-hidden="true" />
              Clashes, over the limit or no seats ({grid.counts.bad})
            </span>
            {!placing && (
              <span>
                <i className="mv-sw cur" aria-hidden="true" />
                Here now
              </span>
            )}
          </div>
          <div className="et-scroll" tabIndex={0} aria-label="Exam sessions, scrolls sideways on small screens">
            <div className="et-grid mv-grid" style={{ '--sessions': grid.sessions.length }} role="grid" aria-label={`Where ${exam.courseCode} can move`}>
              <div className="et-row et-head" role="row">
                <div className="et-day" role="columnheader">
                  Day
                </div>
                {grid.sessions.map((s) => (
                  <div key={s.index} className="et-sh" role="columnheader">
                    <b>
                      {range12(s.startTime, s.endTime)}
                    </b>
                    <span>{s.label}</span>
                  </div>
                ))}
              </div>
              {grid.dates.map((date) => (
                <div key={date} className="et-row" role="row">
                  <div className="et-day" role="rowheader">
                    <b>{weekday(date)}</b>
                    <span>{dayText(date)}</span>
                  </div>
                  {grid.holidays.has(date) && !grid.byKey.has(keyOf(date, grid.sessions[0]?.index)) ? (
                    <div className="et-holiday" role="gridcell">
                      <i className="ic ic-no" aria-hidden="true" />
                      {grid.holidays.get(date)}: no exams
                    </div>
                  ) : (
                    grid.sessions.map((s) => {
                      const o = grid.byKey.get(keyOf(date, s.index));
                      if (!o) return <div key={s.index} className="et-cell" role="gridcell" />;
                      const picked = target?.date === date && target?.session === s.index;
                      const [first, ...rest] = cellText(o);
                      return (
                        <div key={s.index} className="et-cell" role="gridcell">
                          <button
                            type="button"
                            className={`mv-opt ${o.isCurrent ? 'cur' : rate(o)}${picked ? ' on' : ''}`}
                            disabled={o.isCurrent}
                            aria-pressed={o.isCurrent ? undefined : picked}
                            aria-label={`${weekday(date)} ${dayText(date)} ${clock12(s.startTime)}: ${cellText(o).filter(Boolean).join(', ')}`}
                            onClick={() => pick(o)}
                          >
                            <b>{first}</b>
                            {rest.filter(Boolean).map((t) => (
                              <span key={t}>{t}</span>
                            ))}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        <form className="win" id="mvform" ref={panelRef} onSubmit={submit} {...unsaved.formProps} noValidate aria-labelledby="mv-move">
          <div className="win-t wt">
            <span className="t" id="mv-move">
              {target && option ? `${placing ? 'Place' : 'Move'} it to ${when(option)}` : `${placing ? 'Place' : 'Move'} it`}
            </span>
          </div>
          {!target ? (
            <p className="mv-pad u-m-0">Pick a session above to see who the move would affect.</p>
          ) : (
            <>
              <div className="mv-pad" aria-live="polite">
                {lines.bad.length > 0 && (
                  <ul className="mv-lines bad">
                    {lines.bad.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                )}
                {lines.soft.length > 0 && (
                  <ul className="mv-lines warn">
                    {lines.soft.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                )}
                {lines.bad.length === 0 && lines.soft.length === 0 && <p className="u-m-0">No student gets a new clash, a heavier day or goes over the daily limit.</p>}
                <ul className="mv-lines ok">
                  {lines.good.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>

              {preview.status === 'loading' && (
                <p className="px mv-pad" role="status">
                  Finding the students it affects…
                </p>
              )}
              {preview.status === 'error' && (
                <div className="alert" role="alert">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <span>The affected students could not load. {preview.error?.message}</span>
                </div>
              )}
              {preview.status === 'ready' && preview.data.affectedCount > 0 && (
                <div className="mv-who">
                  <h3 className="mv-h">
                    Affected students ({preview.data.affectedCount})
                    {preview.data.affectedCount > preview.data.affectedStudents.length && <span className="help"> · the first {preview.data.affectedStudents.length}, worst first</span>}
                  </h3>
                  <div className="tbl tt mv-st">
                    <div className="tt-body">
                      {preview.data.affectedStudents.map((s) => (
                        <div className="tr" key={s._id}>
                          <div className="tt-nm">
                            <b>{s.fullName || 'Unknown student'}</b>
                            <span>{s.studentId || 'No student ID'}</span>
                          </div>
                          <div className="et-tags">
                            {s.issues.map((i) => (
                              <span key={i} className={`chip ${ISSUE[i]?.chip || ''}`.trim()}>
                                {ISSUE[i]?.label || i}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="tf-sec">
                <div>
                  <h2>Reason</h2>
                  <p>Kept in the exam’s history. Say what the move fixes or why it is needed.</p>
                </div>
                <Field
                  id={REASON_ID}
                  label="Why does it move?"
                  as="textarea"
                  rows={3}
                  maxLength={MAX_REASON + 20}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setNeedsConfirm('');
                  }}
                  placeholder="Clashes with DMET 902 for 12 students"
                  help={`${reasonText.length}/${MAX_REASON} characters.`}
                  error={reasonError || (reasonText.length > MAX_REASON ? `Keep it to ${MAX_REASON} characters.` : '')}
                />
              </div>
              {needsConfirm && (
                <div className="alert warn" role="status">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <span>{needsConfirm} It is still allowed; it is logged as moved anyway.</span>
                </div>
              )}
            </>
          )}
        </form>

        <div className="formbar">
          <span className="sp" />
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(backTo))}>
            Cancel
          </button>
          {!target && (
            <span className="why" id="mv-why">
              <i className="ic ic-warn" aria-hidden="true" />
              Pick a session first
            </span>
          )}
          <button
            type="submit"
            form="mvform"
            className={`btn ${needsConfirm ? 'dan' : 'pri'}`}
            disabled={busy || !target || preview.status === 'loading'}
            aria-describedby={!target ? 'mv-why' : undefined}
          >
            <i className="ic ic-check" aria-hidden="true" />
            {busy ? 'Moving…' : needsConfirm ? `${placing ? 'Place' : 'Move'} anyway` : hard ? `${placing ? 'Place' : 'Move'} it there` : placing ? 'Place it' : 'Move it'}
          </button>
        </div>

        <section className="win" aria-labelledby="mv-hist">
          <div className="win-t wt">
            <span className="t" id="mv-hist">
              History
            </span>
          </div>
          <ExamMoveHistory periodId={periodId} examId={examId} />
        </section>
      </>
    );
  }

  const where = exam
    ? exam.status === 'Scheduled'
      ? `Now ${weekday(exam.date)} ${dayText(exam.date)} at ${clock12(exam.startTime)}`
      : 'Not placed yet'
    : null;

  return (
    <Shell
      path={['COORDINATOR', 'EXAMS', 'MOVE']}
      backTo={backTo}
      help="Each session shows what the move would do to the exam's students. Green is clear. Pick one, give a reason, then move it."
    >
      <div className="s3">
        <PageHead
          title={exam ? `${placing ? 'Place' : 'Move'} ${exam.courseCode}` : 'Move an exam'}
          chip={period ? <span className={`chip ${STATUS_CHIP[period.status] || ''}`.trim()}>{periodName(period)}</span> : undefined}
          subtitle={
            exam
              ? `${exam.courseName || ''} · ${where} · ${plural(exam.studentCount, 'student', 'students')}${exam.secondChanceCount ? ` + ${exam.secondChanceCount} second chance` : ''}`
              : 'Pick a new session for one exam.'
          }
          actions={
            exam && (
              <Link className="btn" to={`${timetableTo}?exam=${examId}`} onClick={unsaved.guardLink(() => navigate(`${timetableTo}?exam=${examId}`))}>
                <i className="ic ic-cal" aria-hidden="true" />
                Timetable
              </Link>
            )
          }
        />
        {body}
      </div>
      {unsaved.dialog}
    </Shell>
  );
}
