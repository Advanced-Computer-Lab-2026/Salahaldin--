import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import StepHead from '../../components/ui/StepHead.jsx';
import NoteField from '../../components/ui/NoteField.jsx';
import Toast from '../../components/ui/Toast.jsx';
import SlotBoard, { WEEKS_AHEAD, firstWeek } from '../../components/appointments/SlotBoard.jsx';
import { ActionModal, AddToCalendar, History, LoadFailed, Loading, StatusChip } from '../../components/appointments/AppointmentBits.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { appointmentsApi } from '../../services/appointmentsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatRelative } from '../../utils/formatDate.js';
import {
  NOTE_MAX,
  NOTICE_HOURS,
  TOPICS,
  addDays,
  clocks12,
  dateKey,
  hostMessage,
  isActive,
  longDate,
  range12,
  shownStatus,
  weekStart,
  whenText
} from '../../utils/appointments.js';
import { useLoad } from './useLoad.js';
import './Appointments.css';

const firstName = (person) => person?.fullName?.replace(/^(Dr|Eng|Prof)\.?\s+/i, '').split(' ')[0] || '';
// "today, 10:00", "yesterday, 09:12", "3 days ago", "on 2 Dec 2026"
const requestedText = (value) => {
  const text = clocks12(formatRelative(value));
  if (/^(Today|Yesterday)/.test(text)) return text.charAt(0).toLowerCase() + text.slice(1);
  return text.endsWith('ago') ? text : `on ${text}`;
};
const hostTitle = (host) => {
  if (host?.role === 'Coordinator') return 'Coordinator';
  if (host?.role !== 'Instructor') return 'Your advisor';
  const codes = (host.courses || []).map((c) => c.courseCode).filter(Boolean);
  const who = host.teachingRole === 'TA' ? 'Your TA' : host.teachingRole === 'Lecturer' ? 'Your lecturer' : 'Your instructor';
  return [who, codes.join(', ')].filter(Boolean).join(' · ');
};

// --- Choose who, pick a time, say why ------------------------------------------------------------------------

// The dropdown's groups, in this order. A student can have many lecturers and TAs, so one dropdown keeps the step
// short however many there are.
const HOST_GROUPS = [
  { label: 'Advising', has: (h) => h.role !== 'Instructor', keepOrder: true },
  {
    label: 'Lecturers',
    has: (h) => h.role === 'Instructor' && h.teachingRole === 'Lecturer'
  },
  {
    label: 'TAs',
    has: (h) => h.role === 'Instructor' && h.teachingRole === 'TA'
  },
  {
    label: 'Instructors',
    has: (h) => h.role === 'Instructor' && h.teachingRole !== 'Lecturer' && h.teachingRole !== 'TA'
  }
];
const hostOption = (host) => {
  if (host.role === 'Coordinator') return `${host.fullName} (Coordinator)`;
  if (host.role !== 'Instructor') return `${host.fullName} (Your advisor)`;
  const codes = (host.courses || []).map((c) => c.courseCode).filter(Boolean);
  return codes.length ? `${host.fullName} · ${codes.join(', ')}` : host.fullName;
};

// One dropdown of everyone the student can book; the step summary above it shows the picked person's office. People
// the student already has an appointment with stay in the list, greyed out: one appointment per person at a time.
function HostPicker({ hosts, taken, value, onChange, disabled }) {
  const byName = (a, b) => String(a.fullName).localeCompare(String(b.fullName));
  return (
    <div className="field ap-host-pick">
      <label htmlFor="ap-host">Person</label>
      <select id="ap-host" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {HOST_GROUPS.map((group) => {
          // Advising keeps the server order (your advisor, then the Coordinator); the rest go by name.
          const list = group.keepOrder ? hosts.filter(group.has) : hosts.filter(group.has).sort(byName);
          if (list.length === 0) return null;
          return (
            <optgroup key={group.label} label={group.label}>
              {list.map((host) => (
                <option key={host.id} value={String(host.id)} disabled={taken.has(String(host.id))}>
                  {hostOption(host)}
                  {taken.has(String(host.id)) ? ' · already booked' : ''}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </div>
  );
}

// One step at a time, like the preferences form: who (only when there is a choice), when, and, for a new request,
// what it is about. Back / Next at the bottom; the last step sends it.
// taken: ids of the people the student already has an active appointment with (not counting the one being moved).
function Booker({ hosts, taken, advising, moving, onDone, onStopMoving, onClose }) {
  const advisor = hosts.find((host) => host.role === 'Advisor');
  const firstFree = (list) => list.find((host) => host && !taken.has(String(host.id)));
  const [hostId, setHostId] = useState(() => String(moving?.host?.id || firstFree([advisor, ...hosts])?.id || ''));
  const [weekFrom, setWeekFrom] = useState(firstWeek);
  const [selected, setSelected] = useState(null);
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState(() => moving?.note || '');
  const [free, setFree] = useState({ status: 'loading', slots: [], error: '' });
  const [freeKey, setFreeKey] = useState(0);
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const jumped = useRef('');

  const host = hosts.find((h) => String(h.id) === hostId) || null;
  const lastWeek = addDays(firstWeek(), 7 * (WEEKS_AHEAD - 1));

  // One read covers every week the board can show; paging between weeks is then instant.
  useEffect(() => {
    if (!hostId) return undefined;
    const controller = new AbortController();
    const from = dateKey();
    const to = addDays(firstWeek(), 7 * WEEKS_AHEAD - 1);
    setFree({ status: 'loading', slots: [], error: '' });
    appointmentsApi
      .availability(hostId, from, to, { signal: controller.signal })
      .then((data) => {
        const slots = Array.isArray(data) ? data : [];
        setFree({ status: 'ready', slots, error: '' });
        // Open the first week that has a free time, once per host.
        if (jumped.current !== hostId) {
          jumped.current = hostId;
          if (slots.length) setWeekFrom(weekStart(slots[0].date));
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError')
          setFree({
            status: 'error',
            slots: [],
            error: cleanMessage(err.message)
          });
      });
    return () => controller.abort();
  }, [hostId, freeKey]);

  const weekSlots = useMemo(() => {
    const end = addDays(weekFrom, 6);
    return free.slots.filter((slot) => slot.date >= weekFrom && slot.date <= end);
  }, [free.slots, weekFrom]);

  const fullNote = [topic, note.trim()].filter(Boolean).join(note.trim() ? ': ' : '');
  const earliestSlot = free.slots[0];

  const freeHosts = hosts.filter((h) => !taken.has(String(h.id))).length;
  const steps = [...(freeHosts > 1 ? ['who'] : []), 'when', ...(moving ? [] : ['what'])];
  const TITLES = {
    who: 'Who do you want to meet?',
    when: moving ? 'Pick a new time' : 'Pick a free time',
    what: 'What is it about?'
  };
  const at = Math.min(step, steps.length - 1);
  const current = steps[at];
  const last = at === steps.length - 1;
  const problemOf = (key) => (key === 'when' && !selected ? 'Pick a free time first.' : '');
  const shownProblem = tried ? problemOf(current) : '';

  const goTo = (target) => {
    // Going forward stops at the first step that still needs an answer.
    const blocking = target > at ? steps.slice(0, target).findIndex((key) => problemOf(key)) : -1;
    setTried(blocking !== -1);
    setError('');
    setStep(blocking !== -1 ? blocking : target);
    // If the card's top is scrolled away, bring it back below the sticky page head (as the schedule builder does).
    const card = document.getElementById('book');
    if (!card) return;
    const head = document.querySelector('.ph');
    const cover = head && getComputedStyle(head).position === 'sticky' ? head.getBoundingClientRect().height : 0;
    const top = card.getBoundingClientRect().top;
    if (top < cover)
      window.scrollTo({
        top: window.scrollY + top - cover - 12,
        behavior: 'smooth'
      });
  };

  const pickHost = (id) => {
    if (id === hostId) return;
    setHostId(id);
    setSelected(null);
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!last) {
      goTo(at + 1);
      return;
    }
    if (!selected) {
      goTo(steps.length);
      return;
    }
    if (fullNote.length > NOTE_MAX) {
      setError(`Keep the topic under ${NOTE_MAX} characters.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const body = { hostId, startAt: selected.startAt };
      const saved = moving ? await appointmentsApi.movePending(moving.id, body) : await appointmentsApi.book({ ...body, note: fullNote });
      onDone(saved, moving ? 'moved' : 'booked');
    } catch (err) {
      // The time may have just been taken: go back to the times and show what is free now.
      setBusy(false);
      setSelected(null);
      setFreeKey((k) => k + 1);
      setStep(steps.indexOf('when'));
      setTried(false);
      setError(cleanMessage(err.message));
    }
  };

  const summary = {
    who: host ? `${host.fullName} · ${host.officeLocation}` : 'Pick who to meet',
    when: selected
      ? `${longDate(selected.date)} · ${range12(selected.startTime, selected.endTime)} with ${host?.fullName}`
      : moving
        ? `Now: ${whenText(moving)}. Pick another time with ${host?.fullName || 'the host'}.`
        : `With ${host?.fullName || 'the host'} · not picked yet`,
    what: 'Optional. The host reads it before answering.'
  }[current];

  const earliest =
    current === 'when' && earliestSlot && free.status === 'ready' && weekStart(earliestSlot.date) !== weekFrom ? (
      <button type="button" className="btn sm" onClick={() => setWeekFrom(weekStart(earliestSlot.date))}>
        Earliest free time →
      </button>
    ) : null;

  return (
    <Window id="book" title={moving ? 'Pick a new time' : 'Book an appointment'} icon={moving ? 'clock' : 'plus'} bodyClassName="win-b col ap-book">
      <form className="col ap-book-f" onSubmit={submit} noValidate aria-labelledby="ap-step-title">
        <StepHead at={at} total={steps.length} title={TITLES[current]} summary={summary} right={earliest} titleId="ap-step-title" />

        {current === 'who' && (
          <div className="col ap-step">
            <HostPicker hosts={hosts} taken={taken} value={hostId} onChange={pickHost} disabled={busy} />
            {advising && !advisor && (
              <p className="help u-m-0">Your advisor hasn't published office hours yet, so they are not in the list.</p>
            )}
          </div>
        )}

        {current === 'when' && (
          <div className="col ap-step">
            <SlotBoard
              label={`Free times with ${host?.fullName || 'the host'}`}
              weekFrom={weekFrom}
              slots={weekSlots}
              status={free.status}
              error={free.error}
              onRetry={() => setFreeKey((k) => k + 1)}
              selected={selected}
              onSelect={(slot) => {
                setSelected(slot);
                setTried(false);
              }}
              onWeek={(days) => setWeekFrom((w) => addDays(w, days))}
              canPrev={weekFrom > firstWeek()}
              canNext={weekFrom < lastWeek}
              current={moving && String(moving.host?.id) === hostId ? moving : null}
              emptyHint={
                free.slots.length === 0
                  ? `${host?.fullName || 'This host'} has no free time in the next ${WEEKS_AHEAD} weeks. Try ${hosts.length > 1 ? 'the other host or ' : ''}again later.`
                  : 'Nothing free this week. Use Later, or jump to the earliest free time.'
              }
            />
            <p className="help u-m-0">
              Times are Cairo time. You can book from {NOTICE_HOURS} hours ahead. Each time is one-to-one, at {host?.officeLocation || 'the host’s office'}.
            </p>
          </div>
        )}

        {current === 'what' && (
          <div className="col ap-step">
            <div className="row ap-topics" role="group" aria-label="Quick topics">
              {TOPICS.map((text) => (
                <button
                  key={text}
                  type="button"
                  className={`ap-topic ${topic === text ? 'on' : ''}`.trim()}
                  aria-pressed={topic === text}
                  onClick={() => setTopic(topic === text ? '' : text)}
                >
                  {text}
                </button>
              ))}
            </div>
            <NoteField
              id="ap-note"
              label="Details for the host"
              value={note}
              onChange={setNote}
              placeholder="e.g. I want to swap CSEN 703 for an elective"
              maxLength={NOTE_MAX - (topic ? topic.length + 2 : 0)}
              rows={3}
              disabled={busy}
            />
          </div>
        )}

        {last && selected && (
          <div className="ap-confirm ready" aria-live="polite">
            <div className="col ap-confirm-t">
              <small>{moving ? 'Move it to' : 'You are asking for'}</small>
              <b>
                {longDate(selected.date)} · {range12(selected.startTime, selected.endTime)}
              </b>
              <span>
                with {host?.fullName} · {selected.officeLocation}
                {!moving && fullNote ? ` · “${fullNote}”` : ''}
              </span>
            </div>
          </div>
        )}
        {last && (
          <p className="help u-m-0">
            {firstName(host) || 'The host'} approves or declines it. You get a notification and an email either way, and a reminder the day before.
          </p>
        )}

        {shownProblem && (
          <span className="msg-err" role="alert">
            <i className="ic ic-warn" aria-hidden="true" />
            {shownProblem}
          </span>
        )}
        {error && (
          <span className="msg-err" role="alert">
            <i className="ic ic-warn" aria-hidden="true" />
            {error}
          </span>
        )}

        <div className="step-nav">
          <button
            type="button"
            className="btn"
            onClick={() => goTo(at - 1)}
            disabled={at === 0 || busy}
            aria-label={at > 0 ? `Back to step ${at}, ${TITLES[steps[at - 1]]}` : 'Back'}
          >
            <i className="ic ic-left" aria-hidden="true" />
            Back
          </button>
          {moving && (
            <button type="button" className="btn" onClick={onStopMoving} disabled={busy}>
              Keep current time
            </button>
          )}
          {!moving && onClose && (
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          )}
          <span className="sp" />
          {last ? (
            <button type="submit" className="btn pri" disabled={busy}>
              {busy ? 'Sending…' : moving ? 'Move my request' : 'Send request'}
            </button>
          ) : (
            <button type="submit" className="btn pri" aria-label={`Next: step ${at + 2}, ${TITLES[steps[at + 1]]}`}>
              Next
              <i className="ic ic-left step-flip" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </Window>
  );
}

// --- My active appointments (one per person) -----------------------------------------------------------------

// The active appointments: one card, one row each (when, who, status, what you can do). The topic, calendar
// link and history open under a row with Details, so the card stays short.
function MyAppointments({ rows, onMove, onWithdraw, onAskCancel }) {
  const [open, setOpen] = useState('');
  return (
    <Window id="current" title={`My appointments · ${rows.length}`} icon="clock" bodyClassName="win-b ap-wb">
      <div className="tbl ap-tbl ap-mtbl" role="table" aria-label="My appointments">
        <div className="th ap-mrow" role="row">
          <span role="columnheader">When</span>
          <span role="columnheader">With</span>
          <span role="columnheader">Status</span>
          <span role="columnheader" className="num">
            Actions
          </span>
        </div>
        {rows.map((row) => {
          const id = String(row.id);
          const host = row.host || {};
          const [day, time] = whenText(row).split(' · '); // "Sat 12 Dec" and "12:00–12:30 PM", on two lines
          return (
            <div key={id} className="ap-mrow-w">
              <div className="tr ap-mrow" role="row">
                <span role="cell" className="ap-when">
                  <b>{day}</b>
                  <span>{time}</span>
                  <span className="sub">{row.officeLocation}</span>
                </span>
                <span role="cell" className="ap-who">
                  <span className="nm">{host.fullName}</span>
                  <span className="sub">{hostTitle(host)}</span>
                </span>
                <span role="cell">
                  <StatusChip status={row.status} />
                </span>
                <span role="cell" className="ap-acts">
                  {row.status === 'Pending' && (
                    <>
                      <button type="button" className="btn sm" onClick={() => onMove(row)}>
                        Change time
                      </button>
                      <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => onWithdraw(row)}>
                        Withdraw…
                      </button>
                    </>
                  )}
                  {row.status === 'Approved' && (
                    <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => onAskCancel(row)}>
                      Ask to cancel…
                    </button>
                  )}
                  <button type="button" className="btn sm" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}>
                    {open === id ? 'Hide' : 'Details'}
                  </button>
                </span>
              </div>
              {open === id && (
                <div className="ap-prow-x col ap-mrow-x">
                  <span className="mut">
                    Requested {requestedText(row.createdAt)}
                    {row.status === 'CancellationRequested' ? ` · you asked to cancel; it stays booked until ${firstName(host) || 'the host'} answers` : ''}
                  </span>
                  {row.note && (
                    <p className="ap-topicline u-m-0">
                      <small>Topic</small>
                      {row.note}
                    </p>
                  )}
                  {(row.status === 'Approved' || row.status === 'CancellationRequested') && <AddToCalendar appointment={row} />}
                  <History appointment={row} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Window>
  );
}

// --- Past appointments ---------------------------------------------------------------------------------------

function PastList({ rows }) {
  const [open, setOpen] = useState('');
  return (
    <Window title={`Past appointments · ${rows.length}`} icon="file" bodyClassName="win-b ap-wb">
      {rows.length === 0 ? (
        <EmptyState mood="asleep" title="Nothing here yet">
          Finished, cancelled and declined appointments show here.
        </EmptyState>
      ) : (
        <div className="tbl ap-tbl" role="table" aria-label="Past appointments">
          <div className="th ap-prow" role="row">
            <span role="columnheader">When</span>
            <span role="columnheader">With</span>
            <span role="columnheader">Topic</span>
            <span role="columnheader">Status</span>
            <span role="columnheader" className="num">
              History
            </span>
          </div>
          {rows.map((row) => {
            const id = String(row.id);
            const message = ['Rejected', 'Cancelled'].includes(row.status) ? hostMessage(row) : '';
            return (
              <div key={id} className="ap-prow-w">
                <div className="tr ap-prow" role="row">
                  <span role="cell">
                    {whenText(row)}
                    <span className="sub">{row.officeLocation}</span>
                  </span>
                  <span role="cell">
                    {row.host?.fullName}
                    <span className="sub">{hostTitle(row.host)}</span>
                  </span>
                  <span role="cell" className="ap-cut">
                    {row.note || <span className="mut">—</span>}
                    {message && <span className="sub">“{message}”</span>}
                  </span>
                  <span role="cell">
                    <StatusChip status={shownStatus(row)} />
                  </span>
                  <span role="cell" className="ap-acts">
                    <button type="button" className="btn sm" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}>
                      {open === id ? 'Hide' : 'Show'}
                    </button>
                  </span>
                </div>
                {open === id && (
                  <div className="ap-prow-x">
                    <History appointment={row} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Window>
  );
}

// --- The page ------------------------------------------------------------------------------------------------

export default function StudentAppointmentsPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const advising = roleKey === 'advisingStudent';
  const mine = useLoad((signal) => appointmentsApi.mine({ signal }), []);
  const hosts = useLoad((signal) => appointmentsApi.hosts({ signal }), []);
  const [movingId, setMovingId] = useState(''); // the pending request whose time is being changed
  const [booking, setBooking] = useState(false); // "Book another appointment" was pressed
  const [acting, setActing] = useState(null); // { kind: 'withdraw' | 'cancel', appointment }
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const hostList = useMemo(() => (Array.isArray(hosts.data) ? hosts.data : []), [hosts.data]);
  const list = useMemo(() => {
    const rows = Array.isArray(mine.data) ? mine.data : [];
    return rows.map((a) => {
      const known = hostList.find((h) => String(h.id) === String(a.host?.id ?? a.host?._id));
      return known?.teachingRole
        ? {
            ...a,
            host: {
              ...a.host,
              teachingRole: known.teachingRole,
              courses: known.courses
            }
          }
        : a;
    });
  }, [mine.data, hostList]);
  // A student can have one active appointment with each person, so several at once with different people.
  const active = list.filter((a) => isActive(a)).sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
  const past = list.filter((a) => !isActive(a)).sort((a, b) => String(b.startAt).localeCompare(String(a.startAt)));
  const hostKey = (a) => String(a.host?.id ?? a.host?._id ?? '');
  const taken = new Set(active.map(hostKey));
  const moving = active.find((a) => String(a.id) === movingId && a.status === 'Pending') || null;
  const ready = mine.status === 'ready';

  const reload = () => {
    mine.reload();
    hosts.reload();
  };

  const startMoving = (appointment) => {
    setBooking(false);
    setMovingId(String(appointment.id));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const done = (saved, kind) => {
    setMovingId('');
    setBooking(false);
    setActing(null);
    const who = saved?.host?.fullName || 'the host';
    const when = saved ? whenText(saved) : '';
    setToast(
      kind === 'booked'
        ? `Request sent to ${who} for ${when}. You'll be notified when they answer.`
        : kind === 'moved'
          ? `Request moved to ${when}. ${who} was notified.`
          : kind === 'withdrawn'
            ? 'Request withdrawn. The time is free again.'
            : `Cancellation asked. ${who} will answer; it stays booked until then.`
    );
    mine.reload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const subtitle = !ready
    ? advising
      ? 'Meet your advisor or the coordinator in their office hours'
      : 'Meet the coordinator in their office hours'
    : active.length === 1
      ? `${active[0].status === 'Approved' ? 'Confirmed' : active[0].status === 'Pending' ? 'Requested' : 'Cancelling'}: ${whenText(active[0])} with ${active[0].host?.fullName}`
      : active.length > 1
        ? `${active.length} upcoming appointments · next: ${whenText(active[0])} with ${active[0].host?.fullName}`
        : 'No upcoming appointment';

  const noHosts = hosts.status === 'ready' && hostList.length === 0;
  const canBookMore = hostList.some((h) => !taken.has(String(h.id)));
  // The booking steps: straight away with no appointment, otherwise after "Book another appointment".
  const wantsBooker = !moving && (active.length === 0 || booking);
  const showBooker = ready && hosts.status === 'ready' && canBookMore && wantsBooker;
  // With appointments on screen and no booking steps open: "Book another appointment" sits in the page head, top right.
  const showMore = ready && active.length > 0 && !moving && !booking && hosts.status === 'ready';

  return (
    <Shell
      path={[advising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'APPOINTMENTS']}
      help={`Book office hours ${advising ? 'with your advisor or the coordinator' : 'with the coordinator'}. One appointment with each person at a time, at least ${NOTICE_HOURS} hours ahead.`}
    >
      <PageHead
        title="Appointments"
        subtitle={subtitle}
        actions={
          showMore && canBookMore ? (
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                setBooking(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <i className="ic ic-plus" aria-hidden="true" />
              Book another appointment
            </button>
          ) : null
        }
      />

      {mine.status === 'loading' && (
        <Window title="My appointment" icon="clock">
          <Loading what="your appointments" />
        </Window>
      )}
      {mine.status === 'error' && <LoadFailed what="your appointments" error={mine.error} onRetry={reload} />}

      {ready && (
        <div className="col ap-page">
          {/* While booking another appointment the page shows only the booking steps, not the ones already made. */}
          {/* Booking another, or moving a request, shows only those steps. Every active appointment is a row of the
              My appointments card, however many there are. */}
          {moving && hosts.status === 'ready' && (
            <Booker
              key={`move-${moving.id}`}
              hosts={hostList}
              taken={new Set([...taken].filter((id) => id !== hostKey(moving)))}
              advising={advising}
              moving={moving}
              onDone={done}
              onStopMoving={() => setMovingId('')}
            />
          )}
          {!booking && !moving && active.length > 0 && (
            <MyAppointments
              rows={active}
              onMove={startMoving}
              onWithdraw={(row) => setActing({ kind: 'withdraw', appointment: row })}
              onAskCancel={(row) => setActing({ kind: 'cancel', appointment: row })}
            />
          )}

          {wantsBooker && hosts.status === 'loading' && (
            <Window title="Book an appointment" icon="plus">
              <Loading what="who you can book" />
            </Window>
          )}
          {wantsBooker && hosts.status === 'error' && <LoadFailed what="who you can book" error={hosts.error} onRetry={hosts.reload} />}
          {wantsBooker && noHosts && (
            <Window title="Book an appointment" icon="plus">
              <EmptyState mood="asleep" title="No office hours yet">
                {advising
                  ? 'Neither your advisor nor the coordinator has published office hours yet. Check again later.'
                  : 'The coordinator has not published office hours yet. Check again later.'}
              </EmptyState>
            </Window>
          )}
          {showBooker && (
            <Booker
              key="new"
              hosts={hostList}
              taken={taken}
              advising={advising}
              moving={null}
              onDone={done}
              onClose={active.length ? () => setBooking(false) : null}
            />
          )}

          {/* With everyone booked the head has no "Book another appointment", so say why. */}
          {showMore && !canBookMore && (
            <p className="help u-m-0 ap-one">You have an appointment with everyone you can book. Book again once one is over, cancelled or declined.</p>
          )}

          {/* While booking (or moving a request) the page shows only the booking steps. */}
          {!showBooker && !moving && <PastList rows={past} />}
        </div>
      )}

      {acting?.kind === 'withdraw' && (
        <ActionModal
          title="Withdraw this request?"
          icon="x"
          intro={`${whenText(acting.appointment)} with ${acting.appointment.host?.fullName}.`}
          messageLabel="Message to the host"
          placeholder="Optional, e.g. My question was answered by email"
          happens={[
            {
              kind: 'n',
              text: 'The request is withdrawn and the time is free for others'
            },
            {
              kind: 'd',
              text: `${firstName(acting.appointment.host) || 'The host'} is notified`
            },
            {
              kind: 'y',
              text: `You can book ${firstName(acting.appointment.host) || 'them'} again straight away`
            }
          ]}
          confirmLabel="Withdraw request"
          busyLabel="Withdrawing…"
          danger
          onConfirm={async (message) => {
            const saved = await appointmentsApi.withdraw(acting.appointment.id, message || undefined);
            done(saved, 'withdrawn');
          }}
          onClose={() => setActing(null)}
        />
      )}
      {acting?.kind === 'cancel' && (
        <ActionModal
          title="Ask to cancel?"
          icon="x"
          intro={`${whenText(acting.appointment)} with ${acting.appointment.host?.fullName} is confirmed, so ${firstName(acting.appointment.host) || 'the host'} decides.`}
          messageLabel="Why are you cancelling?"
          placeholder="Optional, e.g. I have a lab that day"
          happens={[
            {
              kind: 'w',
              text: `${firstName(acting.appointment.host) || 'The host'} accepts or declines the cancellation`
            },
            { kind: 'd', text: 'Until then the appointment stays booked' },
            {
              kind: 'y',
              text: `If accepted, you can book ${firstName(acting.appointment.host) || 'them'} again`
            }
          ]}
          confirmLabel="Ask to cancel"
          busyLabel="Sending…"
          danger
          onConfirm={async (message) => {
            const saved = await appointmentsApi.askToCancel(acting.appointment.id, message || undefined);
            done(saved, 'cancel');
          }}
          onClose={() => setActing(null)}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
