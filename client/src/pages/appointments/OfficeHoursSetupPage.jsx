import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { ActionModal, LoadFailed, Loading } from '../../components/appointments/AppointmentBits.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { appointmentsApi } from '../../services/appointmentsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import {
  ACTIVE,
  DAY_NAMES,
  DAY_SHORT,
  MAX_WINDOWS,
  SLOT_LENGTHS,
  WEEK_ORDER,
  addDays,
  clockOf,
  dateKey,
  isOver,
  longDate,
  plural,
  slotsIn,
  sortWindows,
  toMinutes,
  windowProblems
} from '../../utils/appointments.js';
import { useLoad } from './useLoad.js';
import './Appointments.css';

let rowKey = 0;
const nextKey = () => {
  rowKey += 1;
  return `w${rowKey}`;
};

const toRows = (hours) =>
  sortWindows(hours?.weeklyWindows || []).map((w) => ({
    key: nextKey(),
    dayOfWeek: w.dayOfWeek,
    startTime: w.startTime,
    endTime: w.endTime,
    appointmentDurationMinutes: w.appointmentDurationMinutes
  }));

const comparable = (location, rows) =>
  JSON.stringify({
    location: location.trim(),
    rows: sortWindows(rows).map((r) => [r.dayOfWeek, r.startTime, r.endTime, Number(r.appointmentDurationMinutes)])
  });

// A blank window after the last one: the next weekday, same hours, so adding a week is a few clicks.
function blankAfter(rows) {
  const last = rows[rows.length - 1];
  if (!last) return { key: nextKey(), dayOfWeek: 0, startTime: '10:00', endTime: '12:00', appointmentDurationMinutes: 30 };
  const used = new Set(rows.map((r) => r.dayOfWeek));
  const order = WEEK_ORDER.filter((d) => d !== 5);
  const from = order.indexOf(last.dayOfWeek);
  const day = [...order.slice(from + 1), ...order.slice(0, from + 1)].find((d) => !used.has(d)) ?? last.dayOfWeek;
  return { key: nextKey(), dayOfWeek: day, startTime: last.startTime, endTime: last.endTime, appointmentDurationMinutes: last.appointmentDurationMinutes };
}

// --- The week, as students will see it -----------------------------------------------------------------------

function WeekPreview({ rows, problems }) {
  // Every window with sensible times is drawn; one that overlaps another is drawn in red.
  const valid = rows
    .map((r, i) => ({ ...r, bad: Boolean(problems[i]?.startTime?.startsWith('Overlaps')) }))
    .filter((r, i) => {
      const left = Object.keys(problems[i] || {}).filter((k) => !(k === 'startTime' && r.bad));
      return left.length === 0;
    });
  const anyProblem = problems.some((p) => Object.keys(p).length > 0);
  const days = WEEK_ORDER.filter((d) => d !== 5 || valid.some((r) => r.dayOfWeek === 5));
  const mins = valid.flatMap((r) => [toMinutes(r.startTime), toMinutes(r.endTime)]);
  const from = mins.length ? Math.floor(Math.min(...mins) / 60) * 60 : 8 * 60;
  const to = mins.length ? Math.ceil(Math.max(...mins) / 60) * 60 : 16 * 60;
  const span = Math.max(to - from, 60);
  const total = valid.filter((r) => !r.bad).reduce((n, r) => n + slotsIn(r), 0);
  const hours = [];
  for (let t = from; t <= to; t += 60) hours.push(t);

  return (
    <div className="col ap-prev">
      <div className="ap-prev-g" style={{ '--ap-cols': days.length }} role="img" aria-label={`Your week: ${plural(total, 'appointment', 'appointments')} a week`}>
        <div className="ap-prev-axis" aria-hidden="true">
          {hours.map((t) => (
            <span key={t} style={{ top: `${((t - from) / span) * 100}%` }}>
              {String(t / 60).padStart(2, '0')}
            </span>
          ))}
        </div>
        {days.map((d) => (
          <div key={d} className="ap-prev-d">
            <b>{DAY_SHORT[d]}</b>
            <div className="ap-prev-c">
              {valid
                .filter((r) => r.dayOfWeek === d)
                .map((r) => {
                  const s = toMinutes(r.startTime);
                  const e = toMinutes(r.endTime);
                  const n = slotsIn(r);
                  return (
                    <span key={r.key} className={`ap-prev-b ${r.bad ? 'bad' : ''}`.trim()} style={{ top: `${((s - from) / span) * 100}%`, height: `${((e - s) / span) * 100}%` }}>
                      <b>{r.startTime}</b>
                      <small>{`${n} × ${r.appointmentDurationMinutes}′`}</small>
                    </span>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
      <p className="help u-m-0">
        {anyProblem
          ? 'Fix the windows marked in red before saving.'
          : total > 0
            ? `${plural(total, 'appointment', 'appointments')} a week, each one student.`
            : 'Add a window to see your week.'}
      </p>
    </div>
  );
}

// --- Weekly windows editor -----------------------------------------------------------------------------------

function WindowRow({ row, index, problems, onChange, onRemove, disabled }) {
  const id = (field) => `ap-w${row.key}-${field}`;
  const set = (field, cast = (v) => v) => (event) => onChange({ ...row, [field]: cast(event.target.value) });
  const count = Object.keys(problems).length === 0 ? slotsIn(row) : 0;
  return (
    <div className="ap-wrow" role="group" aria-label={`Window ${index + 1}`}>
      <Field id={id('dayOfWeek')} label="Day" as="select" value={row.dayOfWeek} onChange={set('dayOfWeek', Number)} error={problems.dayOfWeek} disabled={disabled}>
        {WEEK_ORDER.map((d) => (
          <option key={d} value={d}>
            {DAY_NAMES[d]}
            {d === 5 ? ' (weekend)' : ''}
          </option>
        ))}
      </Field>
      <Field id={id('startTime')} label="From" type="time" step={300} value={row.startTime} onChange={set('startTime')} error={problems.startTime} disabled={disabled} />
      <Field id={id('endTime')} label="To" type="time" step={300} value={row.endTime} onChange={set('endTime')} error={problems.endTime} disabled={disabled} />
      <Field
        id={id('appointmentDurationMinutes')}
        label="Each"
        as="select"
        value={row.appointmentDurationMinutes}
        onChange={set('appointmentDurationMinutes', Number)}
        error={problems.appointmentDurationMinutes}
        disabled={disabled}
      >
        {[...new Set([...SLOT_LENGTHS, Number(row.appointmentDurationMinutes)])]
          .filter((m) => m > 0)
          .sort((a, b) => a - b)
          .map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
      </Field>
      <span className="ap-wrow-n" aria-live="polite">
        {count > 0 ? (
          <>
            <b>{count}</b>
            <small>{count === 1 ? 'slot' : 'slots'}</small>
          </>
        ) : (
          <small>—</small>
        )}
      </span>
      <button type="button" className="btn sm out-dan ap-wrow-x" onClick={onRemove} disabled={disabled} aria-label={`Remove ${DAY_NAMES[row.dayOfWeek]} ${row.startTime}–${row.endTime}`}>
        <i className="ic ic-x" aria-hidden="true" />
      </button>
    </div>
  );
}

function WeeklyHours({ hours, onSaved }) {
  const [location, setLocation] = useState(hours?.officeLocation || '');
  const [rows, setRows] = useState(() => toRows(hours));
  const [saved, setSaved] = useState(() => comparable(hours?.officeLocation || '', toRows(hours)));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef(null);

  const problems = useMemo(() => windowProblems(rows), [rows]);
  const locationError = tried && !location.trim() ? 'Enter where students meet you, e.g. C7.215.' : location.length > 240 ? 'Keep it under 240 characters.' : '';
  const shownProblems = tried ? problems : problems.map((p) => (p.startTime?.startsWith('Overlaps') ? { startTime: p.startTime } : {}));
  const dirty = comparable(location, rows) !== saved;
  const isNew = !hours;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = (key, next) => setRows((list) => list.map((r) => (r.key === key ? next : r)));
  const remove = (key) => setRows((list) => list.filter((r) => r.key !== key));
  const add = () => setRows((list) => (list.length >= MAX_WINDOWS ? list : [...list, blankAfter(list)]));
  const discard = () => {
    setLocation(hours?.officeLocation || '');
    setRows(toRows(hours));
    setTried(false);
    setError('');
  };

  const fieldErrors = [
    ...(locationError ? [{ id: 'ap-location', text: `Office: ${locationError}` }] : []),
    ...rows.flatMap((r, i) =>
      Object.entries(problems[i]).map(([field, text]) => ({ id: `ap-w${r.key}-${field}`, text: `${DAY_NAMES[r.dayOfWeek] || 'Window'} ${r.startTime || ''}: ${text}` }))
    )
  ];

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    const bad = !location.trim() || location.length > 240 || problems.some((p) => Object.keys(p).length > 0);
    if (bad) {
      setError('');
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setBusy(true);
    setError('');
    try {
      const body = {
        officeLocation: location.trim(),
        weeklyWindows: sortWindows(rows).map((r) => ({
          dayOfWeek: r.dayOfWeek,
          startTime: r.startTime,
          endTime: r.endTime,
          appointmentDurationMinutes: Number(r.appointmentDurationMinutes)
        }))
      };
      const result = await appointmentsApi.saveOfficeHours(body);
      const nextRows = toRows(result);
      setRows(nextRows);
      setLocation(result.officeLocation);
      setSaved(comparable(result.officeLocation, nextRows));
      setTried(false);
      onSaved(result, isNew);
    } catch (err) {
      setError(cleanMessage(err.message));
      requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ap-hours" onSubmit={submit} noValidate>
      <Window id="weekly" title="Weekly office hours" icon="clock" bodyClassName="win-b col ap-hours-b">
        <ErrorSummary ref={summaryRef} fieldErrors={tried ? fieldErrors : []} messages={[error]} />
        <Field
          id="ap-location"
          label="Where students meet you"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          error={locationError}
          placeholder="e.g. C7.215, Engineering Building"
          help="Changing it moves every upcoming appointment to the new place, and the students are told."
          autoComplete="off"
          maxLength={260}
          disabled={busy}
        />
        <div className="col ap-wlist">
          <div className="row ap-wlist-h">
            <b className="px">Times each week</b>
            <span className="mut">{plural(rows.length, 'window', 'windows')}</span>
          </div>
          {rows.length === 0 ? (
            <EmptyState mood="asleep" title="No times yet">
              Add a window, for example Sunday 10:00–12:00 in 30-minute appointments.
            </EmptyState>
          ) : (
            rows.map((row, index) => (
              <WindowRow
                key={row.key}
                row={row}
                index={index}
                problems={shownProblems[index] || {}}
                onChange={(next) => update(row.key, next)}
                onRemove={() => remove(row.key)}
                disabled={busy}
              />
            ))
          )}
          <div>
            <button type="button" className="btn sm" onClick={add} disabled={busy || rows.length >= MAX_WINDOWS}>
              <i className="ic ic-plus" aria-hidden="true" />
              Add a window
            </button>
          </div>
        </div>
      </Window>

      <Window title="Your week" icon="cal" bodyClassName="win-b col ap-week-b">
        <WeekPreview rows={rows} problems={problems} />
      </Window>

      <div className={`row ap-savebar ${dirty ? 'dirty' : ''}`.trim()} role="region" aria-label="Save office hours">
        <span className="ap-savebar-t" aria-live="polite">
          {dirty ? (
            <>
              <i className="ic ic-warn" aria-hidden="true" />
              {isNew ? 'Not published yet.' : 'Unsaved changes.'}
            </>
          ) : isNew ? (
            'Students can’t book you until you publish.'
          ) : (
            <>
              <i className="ic ic-check" aria-hidden="true" />
              Published. Students see these times.
            </>
          )}
        </span>
        <span className="sp" />
        {dirty && !isNew && (
          <button type="button" className="btn" onClick={discard} disabled={busy}>
            Discard
          </button>
        )}
        <button type="submit" className="btn pri" disabled={busy || (!dirty && !isNew) || (isNew && rows.length === 0)}>
          {busy ? 'Saving…' : isNew ? 'Publish office hours' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

// --- Days away -----------------------------------------------------------------------------------------------

function DaysAway({ hours, appointments, onChanged }) {
  const today = dateKey();
  const [date, setDate] = useState('');
  const [dateError, setDateError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busyDate, setBusyDate] = useState('');
  const [error, setError] = useState('');
  const blocked = (hours?.blockedDates || []).filter((d) => d >= today).sort();
  const passed = (hours?.blockedDates || []).filter((d) => d < today).length;
  const onDay = appointments
    .filter((a) => ACTIVE.includes(a.status) && !isOver(a) && dateKey(a.startAt) === date)
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
  const weekday = date ? new Date(`${date}T12:00:00Z`).getUTCDay() : null;
  const hasHours = date ? (hours?.weeklyWindows || []).some((w) => w.dayOfWeek === weekday) : true;

  const start = (event) => {
    event.preventDefault();
    if (!hours) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setDateError('Pick a date.');
    if (date < today) return setDateError('Pick today or a later date.');
    if (blocked.includes(date)) return setDateError('That day is already blocked.');
    setDateError('');
    setConfirming(true);
  };

  const unblock = async (d) => {
    setBusyDate(d);
    setError('');
    try {
      await appointmentsApi.unblockDate(d);
      onChanged(`${longDate(d)} is open again for booking.`);
    } catch (err) {
      setError(cleanMessage(err.message));
    } finally {
      setBusyDate('');
    }
  };

  return (
    <Window id="away" title={`Days away · ${blocked.length}`} icon="lock" bodyClassName="win-b col ap-away">
      <p className="help u-m-0">Block a day you can't meet, such as a conference or sick day. Nobody can book it, and anything already booked that day is cancelled.</p>
      {!hours ? (
        <p className="mut u-m-0">Publish your weekly office hours first.</p>
      ) : (
        <form className="row ap-away-f" onSubmit={start} noValidate>
          <Field
            id="ap-away-date"
            label="Day"
            type="date"
            min={today}
            max={addDays(today, 366)}
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setDateError('');
            }}
            error={dateError}
            help={date && !dateError ? (hasHours ? `${plural(onDay.length, 'booked appointment', 'booked appointments')} that day` : 'You have no office hours that weekday') : undefined}
          />
          <button type="submit" className="btn" aria-haspopup="dialog">
            <i className="ic ic-lock" aria-hidden="true" />
            Block day…
          </button>
        </form>
      )}
      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {blocked.length > 0 && (
        <ul className="ap-away-l" aria-label="Blocked days">
          {blocked.map((d) => (
            <li key={d}>
              <i className="ic ic-lock" aria-hidden="true" />
              <span className="u-f-1">{longDate(d)}</span>
              <button type="button" className="btn sm" onClick={() => unblock(d)} disabled={Boolean(busyDate)}>
                {busyDate === d ? 'Opening…' : 'Unblock'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {passed > 0 && <p className="help u-m-0">{plural(passed, 'past day is', 'past days are')} not shown.</p>}

      {confirming && (
        <ActionModal
          title={`Block ${longDate(date)}?`}
          icon="lock"
          intro={
            onDay.length
              ? `${plural(onDay.length, 'appointment is', 'appointments are')} booked that day and will be cancelled:`
              : 'Nothing is booked that day yet.'
          }
          messageLabel={onDay.length ? 'Message to the students' : 'Message for anyone affected'}
          placeholder="Optional. Left empty, they are told you are unavailable and asked to book another day."
          happens={[
            { kind: 'n', text: 'Nobody can book that day' },
            onDay.length
              ? { kind: 'n', text: `${plural(onDay.length, 'appointment is', 'appointments are')} cancelled and the students notified` }
              : { kind: 'd', text: 'No booking is affected' },
            { kind: 'd', text: 'You can unblock it later' }
          ]}
          confirmLabel={onDay.length ? `Block and cancel ${onDay.length}` : 'Block day'}
          busyLabel="Blocking…"
          danger={onDay.length > 0}
          onConfirm={async (message) => {
            const result = await appointmentsApi.blockDate(date, message || undefined);
            const n = result?.cancelledAppointments?.length || 0;
            setConfirming(false);
            setDate('');
            onChanged(n ? `${longDate(date)} blocked. ${plural(n, 'appointment was', 'appointments were')} cancelled and the students notified.` : `${longDate(date)} blocked.`);
          }}
          onClose={() => setConfirming(false)}
        >
          {onDay.length > 0 && (
            <ul className="ap-away-hit">
              {onDay.map((a) => (
                <li key={a.id}>
                  <b>
                    {clockOf(a.startAt)}–{clockOf(a.endAt)}
                  </b>{' '}
                  {a.student?.fullName}
                  {a.note ? <span className="mut"> · “{a.note}”</span> : null}
                </li>
              ))}
            </ul>
          )}
        </ActionModal>
      )}
    </Window>
  );
}

// --- The page ------------------------------------------------------------------------------------------------

export default function OfficeHoursSetupPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const base = roleKey === 'coordinator' ? '/coordinator' : '/advisor';
  const hours = useLoad((signal) => appointmentsApi.officeHours({ signal }), []);
  const mine = useLoad((signal) => appointmentsApi.mine({ signal }), []);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const data = hours.status === 'ready' ? hours.data : null;
  const list = Array.isArray(mine.data) ? mine.data : [];
  const upcoming = list.filter((a) => ACTIVE.includes(a.status) && !isOver(a)).length;

  const saved = (result, first) => {
    const moved = result?.updatedAppointmentLocations || 0;
    setToast(
      first
        ? 'Office hours published. Students can book you now.'
        : moved
          ? `Saved. ${plural(moved, 'upcoming appointment moves', 'upcoming appointments move')} to ${result.officeLocation}; the students were told.`
          : 'Office hours saved. Students see the new times.'
    );
    hours.reload();
    mine.reload();
  };

  const changed = (message) => {
    setToast(message);
    hours.reload();
    mine.reload();
  };

  return (
    <Shell
      path={[roleKey === 'coordinator' ? 'COORDINATOR' : 'ADVISOR', 'APPOINTMENTS', 'MY_OFFICE_HOURS']}
      backTo={`${base}/appointments`}
      help="Set the times students can book you each week. Each window is cut into one-to-one appointments of the length you pick."
    >
      <PageHead
        title="My office hours"
        subtitle={
          data
            ? `${plural(data.weeklyWindows.length, 'window', 'windows')} a week · ${data.officeLocation}${upcoming ? ` · ${plural(upcoming, 'appointment', 'appointments')} coming up` : ''}`
            : hours.status === 'ready'
              ? 'Not published yet'
              : 'The times students can book you'
        }
        actions={
          <Link className="btn" to={`${base}/appointments`}>
            <i className="ic ic-cal" aria-hidden="true" />
            Appointments
          </Link>
        }
      />
      {hours.status === 'loading' && (
        <Window title="Weekly office hours" icon="clock">
          <Loading what="your office hours" />
        </Window>
      )}
      {hours.status === 'error' && <LoadFailed what="your office hours" error={hours.error} onRetry={hours.reload} />}
      {hours.status === 'ready' && (
        <div className="ap-setup">
          <WeeklyHours hours={data} onSaved={saved} />
          <DaysAway
            hours={data}
            appointments={list}
            onChanged={changed}
          />
        </div>
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
