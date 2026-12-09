import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import StepHead from '../../components/ui/StepHead.jsx';
import NoteField from '../../components/ui/NoteField.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import SlotBoard, { WEEKS_AHEAD, firstWeek } from '../../components/appointments/SlotBoard.jsx';
import { ActionModal, AddToCalendar, AppointmentStub, History, LoadFailed, Loading, StatusChip } from '../../components/appointments/AppointmentBits.jsx';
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
  { label: 'Lecturers', has: (h) => h.role === 'Instructor' && h.teachingRole === 'Lecturer' },
  { label: 'TAs', has: (h) => h.role === 'Instructor' && h.teachingRole === 'TA' },
  { label: 'Instructors', has: (h) => h.role === 'Instructor' && h.teachingRole !== 'Lecturer' && h.teachingRole !== 'TA' }
];
const hostOption = (host) => {
  if (host.role === 'Coordinator') return `${host.fullName} (Coordinator)`;
  if (host.role !== 'Instructor') return `${host.fullName} (Your advisor)`;
  const codes = (host.courses || []).map((c) => c.courseCode).filter(Boolean);
  return codes.length ? `${host.fullName} · ${codes.join(', ')}` : host.fullName;
};

// One dropdown of everyone the student can book; the step summary above it shows the picked person's office.
function HostPicker({ hosts, value, onChange, disabled }) {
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
                <option key={host.id} value={String(host.id)}>
                  {hostOption(host)}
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
function Booker({ hosts, advising, moving, onDone, onStopMoving }) {
  const advisor = hosts.find((host) => host.role === 'Advisor');
  const [hostId, setHostId] = useState(() => String(moving?.host?.id || advisor?.id || hosts[0]?.id || ''));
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
        if (err.name !== 'AbortError') setFree({ status: 'error', slots: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [hostId, freeKey]);

  const weekSlots = useMemo(() => {
    const end = addDays(weekFrom, 6);
    return free.slots.filter((slot) => slot.date >= weekFrom && slot.date <= end);
  }, [free.slots, weekFrom]);

  const fullNote = [topic, note.trim()].filter(Boolean).join(note.trim() ? ': ' : '');
  const firstFree = free.slots[0];

  const steps = [...(hosts.length > 1 ? ['who'] : []), 'when', ...(moving ? [] : ['what'])];
  const TITLES = { who: 'Who do you want to meet?', when: moving ? 'Pick a new time' : 'Pick a free time', what: 'What is it about?' };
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
    if (top < cover) window.scrollTo({ top: window.scrollY + top - cover - 12, behavior: 'smooth' });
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
    current === 'when' && firstFree && free.status === 'ready' && weekStart(firstFree.date) !== weekFrom ? (
      <button type="button" className="btn sm" onClick={() => setWeekFrom(weekStart(firstFree.date))}>
        Earliest free time →
      </button>
    ) : null;

  return (
    <Window id="book" title={moving ? 'Pick a new time' : 'Book an appointment'} icon={moving ? 'clock' : 'plus'} bodyClassName="win-b col ap-book">
      <form className="col ap-book-f" onSubmit={submit} noValidate aria-labelledby="ap-step-title">
        <StepHead at={at} total={steps.length} title={TITLES[current]} summary={summary} right={earliest} titleId="ap-step-title" />

        {current === 'who' && (
          <div className="col ap-step">
            <HostPicker hosts={hosts} value={hostId} onChange={pickHost} disabled={busy} />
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

// --- My current appointment ----------------------------------------------------------------------------------

function MyAppointment({ appointment, onMove, onWithdraw, onAskCancel }) {
  const host = appointment.host || {};
  const name = firstName(host) || 'Your host';
  const status = appointment.status;
  return (
    <Window id="current" title="My appointment" icon="clock" bodyClassName="win-b col ap-mine">
      <div className="row ap-mine-h">
        <StatusChip status={status} />
        <span className="mut">Requested {requestedText(appointment.createdAt)}</span>
      </div>
      <AppointmentStub appointment={appointment} withLabel={hostTitle(host)} withName={host.fullName} withSub={host.gucEmail} showUntil />
      {appointment.note && (
        <p className="ap-topicline u-m-0">
          <small>Topic</small>
          {appointment.note}
        </p>
      )}

      {status === 'Pending' && (
        <NextBox turn={false} icon="clock">
          Waiting for {name} to approve it. Until then you can move it to another time or withdraw it.
        </NextBox>
      )}
      {status === 'Approved' && (
        <NextBox turn={false} icon="check">
          Confirmed. You and {name} get a reminder the day before.
        </NextBox>
      )}
      {status === 'CancellationRequested' && (
        <NextBox turn={false} icon="clock">
          You asked to cancel. It stays booked until {name} answers.
        </NextBox>
      )}

      <div className="row ap-mine-a">
        {status === 'Pending' && (
          <>
            <button type="button" className="btn" onClick={onMove}>
              <i className="ic ic-clock" aria-hidden="true" />
              Change time
            </button>
            <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={onWithdraw}>
              Withdraw…
            </button>
          </>
        )}
        {(status === 'Approved' || status === 'CancellationRequested') && <AddToCalendar appointment={appointment} small={false} />}
        {status === 'Approved' && (
          <button type="button" className="btn out-dan u-ml-auto" aria-haspopup="dialog" onClick={onAskCancel}>
            Ask to cancel…
          </button>
        )}
      </div>

      <details className="ap-hist">
        <summary>History</summary>
        <History appointment={appointment} />
      </details>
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
  const [moving, setMoving] = useState(false);
  const [acting, setActing] = useState(''); // 'withdraw' | 'cancel'
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const hostList = useMemo(() => (Array.isArray(hosts.data) ? hosts.data : []), [hosts.data]);
  const list = useMemo(() => {
    const rows = Array.isArray(mine.data) ? mine.data : [];
    return rows.map((a) => {
      const known = hostList.find((h) => String(h.id) === String(a.host?.id ?? a.host?._id));
      return known?.teachingRole ? { ...a, host: { ...a.host, teachingRole: known.teachingRole, courses: known.courses } } : a;
    });
  }, [mine.data, hostList]);
  const current = list.find((a) => isActive(a)) || null;
  const past = list.filter((a) => a !== current).sort((a, b) => String(b.startAt).localeCompare(String(a.startAt)));
  const ready = mine.status === 'ready';

  const reload = () => {
    mine.reload();
    hosts.reload();
  };

  const done = (saved, kind) => {
    setMoving(false);
    setActing('');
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
    : current
      ? `${current.status === 'Approved' ? 'Confirmed' : current.status === 'Pending' ? 'Requested' : 'Cancelling'}: ${whenText(current)} with ${current.host?.fullName}`
      : 'No upcoming appointment';

  const noHosts = hosts.status === 'ready' && hostList.length === 0;
  const showBooker = ready && hosts.status === 'ready' && hostList.length > 0 && (!current || (moving && current.status === 'Pending'));

  return (
    <Shell
      path={[advising ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'APPOINTMENTS']}
      help={`Book office hours ${advising ? 'with your advisor or the coordinator' : 'with the coordinator'}. One appointment at a time, at least ${NOTICE_HOURS} hours ahead.`}
    >
      <PageHead title="Appointments" subtitle={subtitle} />

      {mine.status === 'loading' && (
        <Window title="My appointment" icon="clock">
          <Loading what="your appointments" />
        </Window>
      )}
      {mine.status === 'error' && <LoadFailed what="your appointments" error={mine.error} onRetry={reload} />}

      {ready && (
        <div className="col ap-page">
          {current && !moving && (
            <MyAppointment appointment={current} onMove={() => setMoving(true)} onWithdraw={() => setActing('withdraw')} onAskCancel={() => setActing('cancel')} />
          )}

          {hosts.status === 'loading' && !current && (
            <Window title="Book an appointment" icon="plus">
              <Loading what="who you can book" />
            </Window>
          )}
          {hosts.status === 'error' && !current && <LoadFailed what="who you can book" error={hosts.error} onRetry={hosts.reload} />}
          {noHosts && !current && (
            <Window title="Book an appointment" icon="plus">
              <EmptyState mood="asleep" title="No office hours yet">
                {advising
                  ? 'Neither your advisor nor the coordinator has published office hours yet. Check again later.'
                  : 'The coordinator has not published office hours yet. Check again later.'}
              </EmptyState>
            </Window>
          )}
          {showBooker && (
            <Booker key={moving ? `move-${current.id}` : 'new'} hosts={hostList} advising={advising} moving={moving ? current : null} onDone={done} onStopMoving={() => setMoving(false)} />
          )}
          {current && !moving && (
            <p className="help u-m-0 ap-one">You can have one appointment at a time. Book another once this one is over, cancelled or declined.</p>
          )}

          {/* While booking (or moving a request) the page shows only the booking steps. */}
          {!showBooker && <PastList rows={past} />}
        </div>
      )}

      {acting === 'withdraw' && current && (
        <ActionModal
          title="Withdraw this request?"
          icon="x"
          intro={`${whenText(current)} with ${current.host?.fullName}.`}
          messageLabel="Message to the host"
          placeholder="Optional, e.g. My question was answered by email"
          happens={[
            { kind: 'n', text: 'The request is withdrawn and the time is free for others' },
            { kind: 'd', text: `${firstName(current.host) || 'The host'} is notified` },
            { kind: 'y', text: 'You can book a new time straight away' }
          ]}
          confirmLabel="Withdraw request"
          busyLabel="Withdrawing…"
          danger
          onConfirm={async (message) => {
            const saved = await appointmentsApi.withdraw(current.id, message || undefined);
            done(saved, 'withdrawn');
          }}
          onClose={() => setActing('')}
        />
      )}
      {acting === 'cancel' && current && (
        <ActionModal
          title="Ask to cancel?"
          icon="x"
          intro={`${whenText(current)} with ${current.host?.fullName} is confirmed, so ${firstName(current.host) || 'the host'} decides.`}
          messageLabel="Why are you cancelling?"
          placeholder="Optional, e.g. I have a lab that day"
          happens={[
            { kind: 'w', text: `${firstName(current.host) || 'The host'} accepts or declines the cancellation` },
            { kind: 'd', text: 'Until then the appointment stays booked' },
            { kind: 'y', text: 'If accepted, you can book a new time' }
          ]}
          confirmLabel="Ask to cancel"
          busyLabel="Sending…"
          danger
          onConfirm={async (message) => {
            const saved = await appointmentsApi.askToCancel(current.id, message || undefined);
            done(saved, 'cancel');
          }}
          onClose={() => setActing('')}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
