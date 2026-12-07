import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Toast from '../../components/ui/Toast.jsx';
import SlotBoard, { WEEKS_AHEAD, firstWeek } from '../../components/appointments/SlotBoard.jsx';
import { ActionModal, AddToCalendar, History, LoadFailed, Loading, StatusChip } from '../../components/appointments/AppointmentBits.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { RECORD_PATH, getRoleKey } from '../../config/navigation.js';
import { appointmentsApi } from '../../services/appointmentsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatRelative } from '../../utils/formatDate.js';
import {
  ACTIVE,
  addDays,
  clockOf,
  clocks12,
  dateKey,
  dayTitle,
  hostSlots,
  isActive,
  isLapsed,
  isOver,
  longDate,
  plural,
  range12,
  shownStatus,
  untilText,
  weekStart,
  whenText
} from '../../utils/appointments.js';
import { useLoad } from './useLoad.js';
import './Appointments.css';
import './AppointmentTabs.css';

const firstName = (person) => person?.fullName?.split(' ')[0] || 'The student';
const lastAsk = (appointment, action) => [...(appointment.history || [])].reverse().find((item) => item.action === action);

function Who({ student, roleKey }) {
  const to = student?.id && RECORD_PATH[roleKey] ? RECORD_PATH[roleKey](student.id) : null;
  return (
    <span className="col ap-who">
      {to ? (
        <Link className="nm" to={to}>
          {student.fullName}
        </Link>
      ) : (
        <b className="nm">{student?.fullName || 'Unknown student'}</b>
      )}
      <span className="sub">
        {[student?.studentId, student?.role === 'AdvisingStudent' ? 'Advising student' : student?.role === 'NormalStudent' ? 'Normal student' : null]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </span>
  );
}

function When({ appointment, showUntil = true }) {
  return (
    <span className="col ap-when">
      <b>{range12(clockOf(appointment.startAt), clockOf(appointment.endAt))}</b>
      <span className="sub">
        {dayTitle(dateKey(appointment.startAt))}
        {showUntil && !isOver(appointment) ? ` · ${untilText(appointment.startAt)}` : ''}
      </span>
    </span>
  );
}

function Topic({ appointment, extra }) {
  return (
    <span className="col ap-cut">
      {appointment.note ? <span>“{appointment.note}”</span> : <span className="mut">No topic given</span>}
      {extra}
    </span>
  );
}

function MoveModal({ appointment, officeHours, appointments, onDone, onClose }) {
  const slots = useMemo(() => hostSlots(officeHours, appointments, dateKey(), 7 * WEEKS_AHEAD), [officeHours, appointments]);
  const [weekFrom, setWeekFrom] = useState(() => (slots[0] ? weekStart(slots[0].date) : firstWeek()));
  const [selected, setSelected] = useState(null);
  const weekSlots = slots.filter((slot) => slot.date >= weekFrom && slot.date <= addDays(weekFrom, 6));
  const blocked = useMemo(() => new Set(officeHours?.blockedDates || []), [officeHours]);

  return (
    <ActionModal
      title={`Move ${firstName(appointment.student)}'s appointment`}
      icon="clock"
      intro={`Now: ${whenText(appointment)}. Agree the new time with ${firstName(appointment.student)} first; it is confirmed straight away.`}
      messageLabel="Message to the student"
      placeholder="Optional, e.g. As we agreed by email"
      happens={[
        selected
          ? { kind: 'y', text: `Moved to ${longDate(selected.date)}, ${range12(selected.startTime, selected.endTime)}` }
          : { kind: 'd', text: 'Pick a free time from your office hours' },
        { kind: 'd', text: `The old time is freed; ${firstName(appointment.student)} is notified` }
      ]}
      confirmLabel="Move appointment"
      busyLabel="Moving…"
      onConfirm={async (message) => {
        if (!selected) throw new Error('Pick a free time first.');
        const saved = await appointmentsApi.reschedule(appointment.id, selected.startAt, message || undefined);
        onDone(saved);
      }}
      onClose={onClose}
    >
      <SlotBoard
        label="Your free office-hour times"
        weekFrom={weekFrom}
        slots={weekSlots}
        selected={selected}
        onSelect={setSelected}
        onWeek={(days) => setWeekFrom((w) => addDays(w, days))}
        canPrev={weekFrom > firstWeek()}
        canNext={weekFrom < addDays(firstWeek(), 7 * (WEEKS_AHEAD - 1))}
        blocked={blocked}
        current={appointment}
        emptyHint={
          slots.length === 0
            ? 'No free time in your office hours in the coming weeks. Add hours on the Office hours page.'
            : 'Nothing free this week. Try Later.'
        }
      />
    </ActionModal>
  );
}

function WaitingList({ rows, roleKey, busyId, onApprove, onAct }) {
  return (
    <div className="ap-wb">
      {rows.length === 0 ? (
        <EmptyState title="All answered">New requests and cancellation requests show here.</EmptyState>
      ) : (
        <div className="tbl ap-tbl" role="table" aria-label="Waiting for you">
          <div className="th ap-row" role="row">
            <span role="columnheader">When</span>
            <span role="columnheader">Student</span>
            <span role="columnheader">Topic</span>
            <span role="columnheader" className="num">
              Your answer
            </span>
          </div>
          {rows.map((a) => {
            const cancelAsk = a.status === 'CancellationRequested';
            const ask = cancelAsk ? lastAsk(a, 'StudentRequestedCancellation') : lastAsk(a, 'Requested') || lastAsk(a, 'StudentRescheduledPendingRequest');
            const busy = busyId === String(a.id);
            return (
              <div key={a.id} className={`tr ap-row ${cancelAsk ? 'ap-ask' : ''}`.trim()} role="row">
                <span role="cell">
                  <When appointment={a} />
                </span>
                <span role="cell">
                  <Who student={a.student} roleKey={roleKey} />
                </span>
                <span role="cell">
                  <Topic
                    appointment={a}
                    extra={
                      <span className="sub">
                        {cancelAsk ? (
                          <>
                            <b className="ap-flag">Wants to cancel</b>
                            {ask?.message ? ` “${ask.message}”` : ''}
                          </>
                        ) : (
                          `Asked ${ask?.at ? clocks12(formatRelative(ask.at)).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase()) : ''}`
                        )}
                      </span>
                    }
                  />
                </span>
                <span role="cell" className="ap-acts">
                  {cancelAsk ? (
                    <>
                      <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => onAct('keep', a)} disabled={busy}>
                        Keep it…
                      </button>
                      <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => onAct('release', a)} disabled={busy}>
                        Accept cancel…
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => onAct('reject', a)} disabled={busy}>
                        Decline…
                      </button>
                      <button type="button" className="btn sm ok" onClick={() => onApprove(a)} disabled={busy}>
                        <i className="ic ic-check" aria-hidden="true" />
                        {busy ? 'Approving…' : 'Approve'}
                      </button>
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function UpcomingList({ rows, roleKey, onAct }) {
  const today = dateKey();
  const days = [];
  rows.forEach((a) => {
    const key = dateKey(a.startAt);
    const last = days[days.length - 1];
    if (last && last.key === key) last.rows.push(a);
    else days.push({ key, rows: [a] });
  });
  return (
    <div className="ap-wb">
      {rows.length === 0 ? (
        <EmptyState mood="asleep" title="No confirmed appointments">
          Approved requests show here by day, with a reminder to both of you the day before.
        </EmptyState>
      ) : (
        <div className="col ap-agenda">
          {days.map((day) => (
            <section key={day.key} className="ap-agday" aria-label={longDate(day.key)}>
              <h3 className={`ap-agday-h ${day.key === today ? 'today' : ''}`.trim()}>
                {dayTitle(day.key, today)}
                <span>{plural(day.rows.length, 'appointment', 'appointments')}</span>
              </h3>
              <div className="tbl ap-tbl" role="table" aria-label={`Appointments on ${longDate(day.key)}`}>
                {day.rows.map((a) => (
                  <div key={a.id} className="tr ap-row" role="row">
                    <span role="cell">
                      <When appointment={a} />
                    </span>
                    <span role="cell">
                      <Who student={a.student} roleKey={roleKey} />
                    </span>
                    <span role="cell">
                      <Topic
                        appointment={a}
                        extra={<span className="sub">{[a.officeLocation, a.reminderSentAt ? 'Reminder sent' : null].filter(Boolean).join(' · ')}</span>}
                      />
                    </span>
                    <span role="cell" className="ap-acts">
                      <AddToCalendar appointment={a} viewer="host" compact />
                      <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => onAct('move', a)}>
                        Move…
                      </button>
                      <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => onAct('cancel', a)}>
                        Cancel…
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function RecordList({ rows, roleKey, busyId, onOutcome }) {
  if (rows.length === 0) return null;
  return (
    <div className="ap-wb">
      <p className="help ap-pad">These appointments are over. Record what happened; the student is told.</p>
      <div className="tbl ap-tbl" role="table" aria-label="Appointments to record">
        {rows.map((a) => {
          const busy = busyId === String(a.id);
          return (
            <div key={a.id} className="tr ap-row" role="row">
              <span role="cell">
                <When appointment={a} />
              </span>
              <span role="cell">
                <Who student={a.student} roleKey={roleKey} />
              </span>
              <span role="cell">
                <Topic appointment={a} />
              </span>
              <span role="cell" className="ap-acts">
                <button type="button" className="btn sm out-dan" onClick={() => onOutcome(a, 'NoShow')} disabled={busy}>
                  No-show
                </button>
                <button type="button" className="btn sm ok" onClick={() => onOutcome(a, 'Completed')} disabled={busy}>
                  <i className="ic ic-check" aria-hidden="true" />
                  {busy ? 'Saving…' : 'Completed'}
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PastList({ rows, roleKey }) {
  const [open, setOpen] = useState('');
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 10);
  return (
    <div className="ap-wb">
      {rows.length === 0 ? (
        <EmptyState mood="asleep" title="Nothing here yet">
          Completed, declined, cancelled and expired appointments show here.
        </EmptyState>
      ) : (
        <div className="tbl ap-tbl" role="table" aria-label="Past appointments">
          <div className="th ap-prow" role="row">
            <span role="columnheader">When</span>
            <span role="columnheader">Student</span>
            <span role="columnheader">Topic</span>
            <span role="columnheader">Status</span>
            <span role="columnheader" className="num">
              History
            </span>
          </div>
          {shown.map((a) => {
            const id = String(a.id);
            const status = shownStatus(a);
            return (
              <div key={id} className="ap-prow-w">
                <div className="tr ap-prow" role="row">
                  <span role="cell">
                    <When appointment={a} showUntil={false} />
                  </span>
                  <span role="cell">
                    <Who student={a.student} roleKey={roleKey} />
                  </span>
                  <span role="cell">
                    <Topic appointment={a} extra={a.cancellationMessage ? <span className="sub">Note to the student: “{a.cancellationMessage}”</span> : null} />
                  </span>
                  <span role="cell">
                    <StatusChip status={status} />
                  </span>
                  <span role="cell" className="ap-acts">
                    <button type="button" className="btn sm" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}>
                      {open === id ? 'Hide' : 'Show'}
                    </button>
                  </span>
                </div>
                {open === id && (
                  <div className="ap-prow-x">
                    <History appointment={a} />
                  </div>
                )}
              </div>
            );
          })}
          {rows.length > 10 && (
            <div className="ap-more">
              <button type="button" className="btn sm" onClick={() => setAll(!all)}>
                {all ? 'Show the latest 10' : `Show all ${rows.length}`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const ROLE_PATH = { instructor: 'INSTRUCTOR', coordinator: 'COORDINATOR', advisor: 'ADVISOR' };

export default function HostAppointmentsPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const base = `/${ROLE_PATH[roleKey] ? roleKey : 'advisor'}`;
  const [picked, setPicked] = useState('');
  const mine = useLoad((signal) => appointmentsApi.mine({ signal }), []);
  const hours = useLoad((signal) => appointmentsApi.officeHours({ signal }), []);
  const [acting, setActing] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [rowError, setRowError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const list = useMemo(() => (Array.isArray(mine.data) ? mine.data : []), [mine.data]);
  const now = new Date();
  const asc = (a, b) => String(a.startAt).localeCompare(String(b.startAt));
  const waiting = list.filter((a) => ['Pending', 'CancellationRequested'].includes(a.status) && isActive(a, now)).sort(asc);
  const upcoming = list.filter((a) => a.status === 'Approved' && !isOver(a, now)).sort(asc);
  const toRecord = list.filter((a) => ['Approved', 'CancellationRequested'].includes(a.status) && isOver(a, now)).sort(asc);
  const past = list.filter((a) => !ACTIVE.includes(a.status) || isLapsed(a, now)).sort((a, b) => String(b.startAt).localeCompare(String(a.startAt)));
  const ready = mine.status === 'ready';
  const officeHours = hours.status === 'ready' ? hours.data : null;
  const published = Boolean(officeHours?.weeklyWindows?.length);

  const tabs = [
    { key: 'waiting', label: 'Waiting for you', icon: 'inbox', rows: waiting },
    ...(toRecord.length ? [{ key: 'record', label: 'Did they come?', icon: 'check', rows: toRecord }] : []),
    { key: 'upcoming', label: 'Upcoming', icon: 'cal', rows: upcoming },
    { key: 'past', label: 'Past', icon: 'file', rows: past }
  ];
  const tab = tabs.some((t) => t.key === picked) ? picked : waiting.length ? 'waiting' : toRecord.length ? 'record' : upcoming.length ? 'upcoming' : 'waiting';

  const refresh = (message) => {
    setActing(null);
    setRowError('');
    if (message) setToast(message);
    mine.reload();
  };

  const approve = async (a) => {
    if (busyId) return;
    setBusyId(String(a.id));
    setRowError('');
    try {
      await appointmentsApi.decide(a.id, 'approve');
      refresh(`Approved: ${firstName(a.student)} on ${whenText(a)}. They were notified.`);
    } catch (err) {
      setRowError(`Could not approve ${firstName(a.student)}'s request: ${cleanMessage(err.message)}`);
      mine.reload();
    } finally {
      setBusyId('');
    }
  };

  const outcome = async (a, value) => {
    if (busyId) return;
    setBusyId(String(a.id));
    setRowError('');
    try {
      await appointmentsApi.outcome(a.id, value);
      refresh(value === 'Completed' ? `${firstName(a.student)}'s appointment marked completed.` : `${firstName(a.student)} marked as a no-show.`);
    } catch (err) {
      setRowError(`Could not record ${firstName(a.student)}'s appointment: ${cleanMessage(err.message)}`);
      mine.reload();
    } finally {
      setBusyId('');
    }
  };

  const act = (kind, appointment) => {
    setRowError('');
    setActing({ kind, appointment });
  };

  const subtitle = ready
    ? [
        waiting.length ? plural(waiting.length, 'waiting for you', 'waiting for you') : 'Nothing waiting for you',
        plural(upcoming.length, 'upcoming', 'upcoming'),
        toRecord.length ? plural(toRecord.length, 'to record', 'to record') : null
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Office-hour appointments students booked with you';

  const a = acting?.appointment;
  const who = a ? firstName(a.student) : '';

  return (
    <Shell
      path={[ROLE_PATH[roleKey] || 'ADVISOR', 'APPOINTMENTS']}
      help="Students book your published office hours. Approve or decline each request; both of you get a reminder the day before."
    >
      <PageHead
        title="Appointments"
        subtitle={subtitle}
        actions={
          <Link className="btn" to={`${base}/office-hours`}>
            <i className="ic ic-clock" aria-hidden="true" />
            My office hours
          </Link>
        }
      />

      {hours.status === 'ready' && !published && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">No office hours published</b>
            <span>Students can't book you until you publish your weekly office hours.</span>
            <div>
              <Link className="btn sm pri" to={`${base}/office-hours`}>
                Publish office hours →
              </Link>
            </div>
          </div>
        </div>
      )}

      {rowError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">It didn't go through</b>
            <span>{rowError}</span>
            <span>The lists now show the latest state.</span>
          </div>
        </div>
      )}

      {mine.status === 'loading' && (
        <Window title="Appointments" icon="cal">
          <Loading what="your appointments" />
        </Window>
      )}
      {mine.status === 'error' && <LoadFailed what="your appointments" error={mine.error} onRetry={mine.reload} />}

      {ready && (
        <section className="win s3 iap-card" aria-label="Appointments">
          <nav className="rtabs ftabs iap-tabs" role="tablist" aria-label="Appointments">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`iap-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls="iap-panel"
                className={`tab ${tab === t.key ? 'on' : ''}`.trim()}
                onClick={() => setPicked(t.key)}
              >
                <i className={`ic ic-${t.icon}`} aria-hidden="true" />
                {t.label}
                <b>{t.rows.length}</b>
              </button>
            ))}
          </nav>
          <div className="iap-panel" role="tabpanel" id="iap-panel" aria-labelledby={`iap-tab-${tab}`}>
            {tab === 'waiting' && <WaitingList rows={waiting} roleKey={roleKey} busyId={busyId} onApprove={approve} onAct={act} />}
            {tab === 'record' && <RecordList rows={toRecord} roleKey={roleKey} busyId={busyId} onOutcome={outcome} />}
            {tab === 'upcoming' && <UpcomingList rows={upcoming} roleKey={roleKey} onAct={act} />}
            {tab === 'past' && <PastList rows={past} roleKey={roleKey} />}
          </div>
        </section>
      )}

      {acting?.kind === 'reject' && (
        <ActionModal
          title={`Decline ${who}'s request?`}
          icon="x"
          intro={`${whenText(a)}${a.note ? ` · “${a.note}”` : ''}`}
          messageLabel={`Message to ${who}`}
          placeholder="Optional. Left empty, they are asked to choose another day or time."
          happens={[
            { kind: 'n', text: 'The request is declined and the time is free again' },
            { kind: 'd', text: `${who} is notified and can book another time` }
          ]}
          confirmLabel="Decline request"
          busyLabel="Declining…"
          danger
          onConfirm={async (message) => {
            await appointmentsApi.decide(a.id, 'reject', message || undefined);
            refresh(`${who}'s request declined. They were notified.`);
          }}
          onClose={() => setActing(null)}
        />
      )}
      {acting?.kind === 'release' && (
        <ActionModal
          title={`Cancel ${who}'s appointment?`}
          icon="x"
          intro={`${who} asked to cancel ${whenText(a)}.`}
          messageLabel={`Message to ${who}`}
          placeholder="Optional"
          happens={[
            { kind: 'n', text: 'The appointment is cancelled and the time is free again' },
            { kind: 'd', text: `${who} is notified and can book another time` }
          ]}
          confirmLabel="Accept cancellation"
          busyLabel="Cancelling…"
          danger
          onConfirm={async (message) => {
            await appointmentsApi.decideCancellation(a.id, 'approve', message || undefined);
            refresh(`${who}'s appointment cancelled as they asked.`);
          }}
          onClose={() => setActing(null)}
        />
      )}
      {acting?.kind === 'keep' && (
        <ActionModal
          title={`Keep ${who}'s appointment?`}
          icon="check"
          intro={`${who} asked to cancel ${whenText(a)}. Keeping it means it still happens.`}
          messageLabel={`Message to ${who}`}
          placeholder="Optional, e.g. Please come, we need to finish your draft"
          happens={[
            { kind: 'y', text: 'The appointment stays confirmed' },
            { kind: 'd', text: `${who} is told the cancellation was declined` }
          ]}
          confirmLabel="Keep appointment"
          busyLabel="Saving…"
          onConfirm={async (message) => {
            await appointmentsApi.decideCancellation(a.id, 'reject', message || undefined);
            refresh(`${who}'s appointment stays on ${whenText(a)}.`);
          }}
          onClose={() => setActing(null)}
        />
      )}
      {acting?.kind === 'cancel' && (
        <ActionModal
          title={`Cancel ${who}'s appointment?`}
          icon="x"
          intro={`${whenText(a)}${a.note ? ` · “${a.note}”` : ''}`}
          messageLabel={`Message to ${who}`}
          placeholder="Optional. Left empty, they are asked to choose another time."
          happens={[
            { kind: 'n', text: 'The appointment is cancelled and the time is free again' },
            { kind: 'd', text: `${who} is notified by notification and email` }
          ]}
          confirmLabel="Cancel appointment"
          busyLabel="Cancelling…"
          danger
          onConfirm={async (message) => {
            await appointmentsApi.cancel(a.id, message || undefined);
            refresh(`${who}'s appointment cancelled. They were notified.`);
          }}
          onClose={() => setActing(null)}
        />
      )}
      {acting?.kind === 'move' && (
        <MoveModal
          appointment={a}
          officeHours={officeHours}
          appointments={list}
          onDone={(saved) => refresh(`${who}'s appointment moved to ${whenText(saved)}. They were notified.`)}
          onClose={() => setActing(null)}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
