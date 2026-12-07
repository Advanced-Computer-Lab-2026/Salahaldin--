import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { ActionModal, LoadFailed, Loading } from '../../components/appointments/AppointmentBits.jsx';
import { WEEKS_AHEAD } from '../../components/appointments/SlotBoard.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { appointmentsApi } from '../../services/appointmentsApi.js';
import { instructorApi } from '../../services/instructor.js';
import { loadCurrentTerm } from '../../state/useCurrentTerm.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { DAYS, PERIODS } from '../../utils/offerings.js';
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
  rangeTitle,
  slotsIn,
  sortWindows,
  toMinutes,
  weekStart,
  windowProblems,
  clock12 as to12,
  range12
} from '../../utils/appointments.js';
import { useLoad } from './useLoad.js';
import { useLoad as useTeachingLoad } from '../../components/instructor/useLoad.js';
import './Appointments.css';
import './OfficeHoursWeek.css';

const SLOTS = PERIODS.map((p, i) => ({ ...p, i, start: toMinutes(p.startTime), end: toMinutes(p.endTime) }));
const TONE = { Lecture: 'c', Tutorial: 't', Lab: 'l' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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

const span = (r) => [toMinutes(r.startTime), toMinutes(r.endTime)];
const firstName = (person) => person?.fullName?.split(' ')[0] || 'Student';
const shortDate = (key) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const weekdayOfKey = (key) => new Date(`${key}T12:00:00Z`).getUTCDay();
const dayDate = (key) => `${DAY_SHORT[weekdayOfKey(key)]} ${shortDate(key)}`;
const onPeriods = (s, e) => SLOTS.some((p) => p.start === s) && SLOTS.some((p) => p.end === e);

function periodSpan(start, end) {
  const overlap = SLOTS.map((p) => Math.max(0, Math.min(p.end, end) - Math.max(p.start, start)));
  let picked = SLOTS.map((p) => p.i).filter((i) => overlap[i] > 0 && overlap[i] * 2 >= SLOTS[i].end - SLOTS[i].start);
  if (picked.length === 0) {
    const best = Math.max(...overlap);
    if (best > 0) picked = [overlap.indexOf(best)];
    else {
      const next = SLOTS.findIndex((p) => p.start >= end);
      picked = [next === -1 ? SLOTS.length - 1 : Math.max(0, next - 1)];
    }
  }
  return { from: Math.min(...picked), to: Math.max(...picked) };
}

function clusters(items) {
  const out = [];
  [...items]
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .forEach((s) => {
      const last = out[out.length - 1];
      if (last && s.from <= last.to) {
        last.items.push(s);
        last.to = Math.max(last.to, s.to);
      } else out.push({ from: s.from, to: s.to, items: [s] });
    });
  return out;
}

function clashesOf(row, teaching) {
  const [s, e] = span(row);
  if (s == null || e == null) return [];
  return teaching.filter((t) => t.dayOfWeek === row.dayOfWeek && t.start < e && s < t.end);
}

function HoursItem({ row, booked, selected, bad, clash, onPick, onGrab, onRemove }) {
  const n = slotsIn(row);
  const [s, e] = span(row);
  const asked = booked.filter((a) => a.status === 'Pending').length;
  const taken = booked.length - asked;
  return (
    <span className={`iwk-oh ${selected ? 'on' : ''} ${bad || clash ? 'bad' : ''}`.replace(/\s+/g, ' ').trim()}>
      <button
        id={`iow-b-${row.key}`}
        type="button"
        className="iwk-ohb"
        onClick={onPick}
        onKeyDown={(event) => {
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            onRemove();
          }
        }}
        aria-pressed={selected}
        aria-label={`Office hours ${DAY_NAMES[row.dayOfWeek]} ${range12(row.startTime, row.endTime)}, ${plural(n, 'appointment', 'appointments')}${booked.length ? `, ${booked.length} booked` : ''}`}
      >
        <b>{clash ? 'Office hours · Clash' : 'Office hours'}</b>
        {!onPeriods(s, e) && <span className="iwk-tm">{range12(row.startTime, row.endTime)}</span>}
        {n > 0 && <span className="iwk-n">{`${n} × ${row.appointmentDurationMinutes}′`}</span>}
        {(taken > 0 || asked > 0) && (
          <span className="iwk-bks">
            {taken > 0 && <span className="iwk-bk">{`${taken} booked`}</span>}
            {asked > 0 && <span className="iwk-bk pend">{`${asked} asking`}</span>}
          </span>
        )}
      </button>
      <span className="iwk-grip" onPointerDown={onGrab} title="Drag to make it longer or shorter" aria-hidden="true" />
    </span>
  );
}

function bookedIn(row, list) {
  const [s, e] = span(row);
  if (s == null || e == null) return [];
  return list
    .filter((a) => {
      const m = toMinutes(clockOf(a.startAt));
      return m != null && m >= s && m < e;
    })
    .sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
}

function Inspector({ row, date, booked, problems, clashes, disabled, onChange, onRemove, onDone }) {
  const id = (field) => `iow-${field}`;
  const set =
    (field, cast = (v) => v) =>
    (event) =>
      onChange({ ...row, [field]: cast(event.target.value) });
  const n = Object.keys(problems).length === 0 ? slotsIn(row) : 0;
  return (
    <div className="col iow-insp" role="group" aria-label="Selected office hours">
      <div className="row iow-insp-h">
        <b className="px">{DAY_NAMES[row.dayOfWeek]}</b>
        <span className="sp" />
        <button type="button" className="btn sm" onClick={onDone}>
          Done
        </button>
      </div>
      <Field
        id={id('dayOfWeek')}
        label="Day"
        as="select"
        value={row.dayOfWeek}
        onChange={set('dayOfWeek', Number)}
        error={problems.dayOfWeek}
        disabled={disabled}
      >
        {WEEK_ORDER.map((d) => (
          <option key={d} value={d}>
            {DAY_NAMES[d]}
            {d === 5 ? ' (weekend)' : ''}
          </option>
        ))}
      </Field>
      <div className="iow-two">
        <Field
          id={id('startTime')}
          label="From"
          type="time"
          step={300}
          value={row.startTime}
          onChange={set('startTime')}
          error={problems.startTime}
          disabled={disabled}
        />
        <Field
          id={id('endTime')}
          label="To"
          type="time"
          step={300}
          value={row.endTime}
          onChange={set('endTime')}
          error={problems.endTime}
          disabled={disabled}
        />
      </div>
      <Field
        id={id('appointmentDurationMinutes')}
        label="Each appointment"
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
      <p className="help u-m-0" aria-live="polite">
        {n > 0 ? `${plural(n, 'student', 'students')} can book this window each week.` : 'Fix the times above to see how many students fit.'}
      </p>
      {booked.length > 0 && (
        <div className="col iow-bkl">
          <b className="px">{`Booked ${dayDate(date)}`}</b>
          <ul>
            {booked.map((a) => (
              <li key={a.id} className={a.status === 'Pending' ? 'pend' : ''}>
                <span>{to12(clockOf(a.startAt))}</span>
                {a.student?.fullName || firstName(a.student)}
                {a.status === 'Pending' && <em>asking</em>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {clashes.length > 0 && (
        <p className="iow-warn u-m-0" role="status">
          <i className="ic ic-warn" aria-hidden="true" />
          Overlaps your {clashes.map((t) => t.label).join(', ')}.
        </p>
      )}
      <div>
        <button type="button" className="btn sm out-dan" onClick={onRemove} disabled={disabled}>
          <i className="ic ic-x" aria-hidden="true" />
          Remove these hours
        </button>
      </div>
    </div>
  );
}

function Tips({ away, marks, canAdd, onAdd, onJump, onToggle }) {
  return (
    <div className="col iow-insp">
      <ul className="iow-tips">
        <li>
          <b>Drag</b> across a day to add hours
        </li>
        <li>
          <b>Click</b> hours to edit them
        </li>
        <li>
          <b>Click a day</b> to block it
        </li>
      </ul>
      <div>
        <button type="button" className="btn sm" onClick={onAdd} disabled={!canAdd}>
          <i className="ic ic-plus" aria-hidden="true" />
          {canAdd ? 'Add hours' : `Up to ${MAX_WINDOWS} windows`}
        </button>
      </div>
      <div className="col iow-away-box">
        <div className="row iow-away-h">
          <i className="ic ic-lock" aria-hidden="true" />
          <b className="px">Days away</b>
          <span className="iow-count">{away.length}</span>
        </div>
        {away.length === 0 ? (
          <p className="help u-m-0">None blocked.</p>
        ) : (
          <ul className="iow-away" aria-label="Days away">
            {away.map((d) => (
              <li key={d} className={marks[d] ? 'pend' : ''}>
                <button type="button" className="iow-away-d" onClick={() => onJump(d)} title="Show this week">
                  {dayDate(d)}
                </button>
                {marks[d] && <small>Not saved</small>}
                <button type="button" className="iow-away-x" onClick={() => onToggle(d)} aria-label={`Unblock ${longDate(d)}`} title="Unblock">
                  <i className="ic ic-x" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="help u-m-0">{`Students book up to ${WEEKS_AHEAD} weeks ahead, so you can block days in that time.`}</p>
      </div>
    </div>
  );
}

function OfficeWeek({ hours, appointments, teaching, teaches, teachingNote, pick, onSaved }) {
  const today = dateKey();
  const thisWeek = weekStart(today);
  const [location, setLocation] = useState(hours?.officeLocation || '');
  const [rows, setRows] = useState(() => toRows(hours));
  const [saved, setSaved] = useState(() => comparable(hours?.officeLocation || '', toRows(hours)));
  const [selected, setSelected] = useState(() => {
    if (!pick) return '';
    const at = SLOTS[pick.period]?.start;
    const hit = rows.find((r) => {
      const [s, e] = span(r);
      return r.dayOfWeek === pick.dayOfWeek && s != null && at != null && s < (SLOTS[pick.period]?.end ?? at) && e > at;
    });
    return hit ? hit.key : '';
  });
  const [weekFrom, setWeekFrom] = useState(thisWeek);
  const [draft, setDraft] = useState(null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [marks, setMarks] = useState({});
  const [confirming, setConfirming] = useState(false);
  const drag = useRef(null);
  const gridRef = useRef(null);
  const headRefs = useRef([]);
  const summaryRef = useRef(null);

  const problems = useMemo(() => windowProblems(rows), [rows]);
  const hoursDirty = comparable(location, rows) !== saved;
  const pending = Object.entries(marks);
  const dirty = hoursDirty || pending.length > 0;
  const isNew = !hours;
  const blockedSet = useMemo(() => new Set(hours?.blockedDates || []), [hours]);
  const isAway = (date) => marks[date] === 'block' || (blockedSet.has(date) && marks[date] !== 'open');
  const lastWeek = addDays(thisWeek, 7 * (WEEKS_AHEAD - 1));
  const awayList = [...new Set([...blockedSet, ...Object.keys(marks)])].filter((d) => d >= today && isAway(d)).sort();
  const toggle = (date) =>
    setMarks((m) => {
      const next = { ...m };
      if (next[date]) delete next[date];
      else next[date] = blockedSet.has(date) ? 'open' : 'block';
      return next;
    });
  const locationError =
    tried && !location.trim() ? 'Enter the room students come to, e.g. C7.215.' : location.length > 240 ? 'Keep it under 240 characters.' : '';

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const weekEnd = addDays(weekFrom, 6);
  const dateOf = (dow) => addDays(weekFrom, WEEK_ORDER.indexOf(dow));
  const live = appointments.filter((a) => ACTIVE.includes(a.status) && !isOver(a));
  const weekly = rows.filter((r, i) => Object.keys(problems[i]).length === 0).reduce((n, r) => n + slotsIn(r), 0);
  const current = rows.find((r) => r.key === selected);
  const currentIndex = rows.findIndex((r) => r.key === selected);
  const fridays = rows.filter((r) => r.dayOfWeek === 5);

  const update = (key, next) => setRows((list) => list.map((r) => (r.key === key ? next : r)));
  const remove = (key) => {
    setRows((list) => list.filter((r) => r.key !== key));
    setSelected('');
  };

  const placed = (dow, skip = '') => {
    const classes = teaching.filter((t) => t.dayOfWeek === dow).map((t) => ({ kind: 'class', item: t, ...periodSpan(t.start, t.end) }));
    const windows = rows
      .filter((r) => r.dayOfWeek === dow && r.key !== skip)
      .filter((r) => {
        const [s, e] = span(r);
        return s != null && e != null && e > s;
      })
      .map((r) => ({ kind: 'hours', item: r, ...periodSpan(...span(r)) }));
    return [...classes, ...windows];
  };

  const takenOn = (dow, skip = '') => {
    const taken = new Set();
    placed(dow, skip).forEach((p) => {
      for (let i = p.from; i <= p.to; i += 1) taken.add(i);
    });
    return taken;
  };

  const periodAt = (x) => {
    const rects = headRefs.current.map((el) => el?.getBoundingClientRect()).filter(Boolean);
    if (!rects.length) return 0;
    if (x < rects[0].left) return 0;
    const hit = rects.findIndex((r) => x >= r.left && x < r.right);
    return hit === -1 ? rects.length - 1 : hit;
  };

  const reach = (anchor, target, taken) => {
    let lo = anchor;
    let hi = anchor;
    while (lo > target && !taken.has(lo - 1)) lo -= 1;
    while (hi < target && !taken.has(hi + 1)) hi += 1;
    return { from: lo, to: hi };
  };

  const addWindow = (dow, from, to) => {
    if (rows.length >= MAX_WINDOWS) return;
    const row = { key: nextKey(), dayOfWeek: dow, startTime: SLOTS[from].startTime, endTime: SLOTS[to].endTime, appointmentDurationMinutes: 30 };
    setRows((list) => [...list, row]);
    setSelected(row.key);
  };

  const startNew = (event, dow, p) => {
    if (event.button !== 0 || busy || rows.length >= MAX_WINDOWS) return;
    event.preventDefault();
    gridRef.current?.setPointerCapture(event.pointerId);
    drag.current = { mode: 'new', dow, anchor: p, taken: takenOn(dow) };
    setDraft({ dow, from: p, to: p });
  };

  const startResize = (row) => (event) => {
    if (event.button !== 0 || busy) return;
    event.preventDefault();
    event.stopPropagation();
    const [s, e] = span(row);
    if (s == null || e == null) return;
    gridRef.current?.setPointerCapture(event.pointerId);
    drag.current = { mode: 'resize', key: row.key, from: periodSpan(s, e).from, taken: takenOn(row.dayOfWeek, row.key) };
    setSelected(row.key);
  };

  const move = (event) => {
    const d = drag.current;
    if (!d) return;
    const p = periodAt(event.clientX);
    if (d.mode === 'new') {
      setDraft({ dow: d.dow, ...reach(d.anchor, p, d.taken) });
      return;
    }
    const { to } = reach(d.from, Math.max(p, d.from), d.taken);
    const row = rows.find((r) => r.key === d.key);
    if (row && row.endTime !== SLOTS[to].endTime) update(d.key, { ...row, endTime: SLOTS[to].endTime });
  };

  const drop = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.mode !== 'new') return;
    const box = draft;
    setDraft(null);
    if (box) addWindow(box.dow, box.from, box.to);
  };

  const add = () => {
    const day = DAYS.map((name) => DAY_NAMES.indexOf(name)).find((dow) => takenOn(dow).size < SLOTS.length);
    if (day == null) return;
    const taken = takenOn(day);
    const p = SLOTS.findIndex((s) => !taken.has(s.i));
    addWindow(day, p, p);
  };

  const discard = () => {
    setLocation(hours?.officeLocation || '');
    setRows(toRows(hours));
    setMarks({});
    setSelected('');
    setTried(false);
    setError('');
  };

  const fieldErrors = [
    ...(locationError ? [{ id: 'iow-location', text: `Room: ${locationError}` }] : []),
    ...rows.flatMap((r, i) =>
      Object.values(problems[i]).map((text) => ({ id: `iow-b-${r.key}`, text: `${DAY_NAMES[r.dayOfWeek] || 'Window'} ${r.startTime || ''}: ${text}` }))
    )
  ];

  const toBlock = pending.filter(([, kind]) => kind === 'block').map(([d]) => d);
  const toOpen = pending.filter(([, kind]) => kind === 'open').map(([d]) => d);
  const hit = live.filter((a) => toBlock.includes(dateKey(a.startAt))).sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));

  const openTimes = (date) => rows.filter((r) => r.dayOfWeek === weekdayOfKey(date)).reduce((n, r) => n + slotsIn(r), 0);
  const changeText = [
    hoursDirty ? 'Office hours changed' : '',
    ...toBlock.map((d) => {
      const n = openTimes(d);
      return `Blocking ${dayDate(d)}${n ? ` removes ${plural(n, 'open time', 'open times')}` : ''}`;
    }),
    ...toOpen.map((d) => `Opening ${dayDate(d)} again`)
  ]
    .filter(Boolean)
    .join(' · ')
    .concat('. Not saved yet.');

  const run = async (message) => {
    setBusy(true);
    setError('');
    const done = [];
    let result = null;
    let cancelled = 0;
    try {
      if (hoursDirty || isNew) {
        result = await appointmentsApi.saveOfficeHours({
          officeLocation: location.trim(),
          weeklyWindows: sortWindows(rows).map((r) => ({
            dayOfWeek: r.dayOfWeek,
            startTime: r.startTime,
            endTime: r.endTime,
            appointmentDurationMinutes: Number(r.appointmentDurationMinutes)
          }))
        });
        const nextRows = toRows(result);
        setRows(nextRows);
        setLocation(result.officeLocation);
        setSaved(comparable(result.officeLocation, nextRows));
      }
      for (const date of toBlock) {
        const answer = await appointmentsApi.blockDate(date, message || undefined);
        cancelled += answer?.cancelledAppointments?.length || 0;
        done.push(date);
      }
      for (const date of toOpen) {
        await appointmentsApi.unblockDate(date);
        done.push(date);
      }
      const moved = result?.updatedAppointmentLocations || 0;
      const parts = [
        result
          ? isNew
            ? 'Office hours published. Students can book you now'
            : moved
              ? `Saved. ${plural(moved, 'upcoming appointment moves', 'upcoming appointments move')} to ${result.officeLocation}`
              : 'Office hours saved'
          : '',
        toBlock.length
          ? `${plural(toBlock.length, 'day', 'days')} blocked${cancelled ? `, ${plural(cancelled, 'appointment', 'appointments')} cancelled and the students told` : ''}`
          : '',
        toOpen.length ? `${plural(toOpen.length, 'day', 'days')} open again` : ''
      ].filter(Boolean);
      setMarks({});
      setSelected('');
      setTried(false);
      onSaved(`${parts.join('. ')}.`);
    } catch (err) {
      setMarks((m) => Object.fromEntries(Object.entries(m).filter(([d]) => !done.includes(d))));
      setError(cleanMessage(err.message));
      requestAnimationFrame(() => summaryRef.current?.focus());
      if (done.length || result) onSaved('');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    const firstBad = rows.find((r, i) => Object.keys(problems[i]).length > 0);
    if (!location.trim() || location.length > 240 || firstBad) {
      setError('');
      if (firstBad) setSelected(firstBad.key);
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    if (hit.length) setConfirming(true);
    else run('');
  };

  const dayRow = (name, index) => {
    const dow = DAY_NAMES.indexOf(name);
    const row = index + 2;
    const date = dateOf(dow);
    const past = date < today;
    const away = isAway(date);
    const mark = marks[date];
    const bookedThatDay = live.filter((a) => dateKey(a.startAt) === date);
    const state = past ? 'Passed' : mark === 'block' ? 'Away · not saved' : mark === 'open' ? 'Open · not saved' : away ? 'Away' : 'Block day';
    const groups = clusters(placed(dow));
    const free = SLOTS.filter((p) => !groups.some((g) => g.from <= p.i && g.to >= p.i));
    const picking = draft?.dow === dow ? draft : null;
    return [
      <button
        key={`${name}-h`}
        type="button"
        className={`iwk-d ${away ? 'away' : ''} ${mark ? 'pend' : ''} ${date === today ? 'today' : ''}`.replace(/\s+/g, ' ').trim()}
        style={{ gridColumn: 1, gridRow: row }}
        onClick={() => toggle(date)}
        disabled={past || busy}
        aria-pressed={away}
        aria-label={`${longDate(date)}: ${past ? 'this day has passed' : away ? 'blocked, click to open it again' : 'click to block this day'}${mark ? ', not saved yet' : ''}`}
      >
        <b>{name}</b>
        <span>
          {shortDate(date)}
          {bookedThatDay.length > 0 && <em>{`${bookedThatDay.length} booked`}</em>}
        </span>
        <small>
          {away && <i className="ic ic-lock" aria-hidden="true" />}
          {state}
        </small>
      </button>,
      ...free.map((p) => {
        const on = picking && p.i >= picking.from && p.i <= picking.to;
        if (away)
          return (
            <span key={`${name}-f${p.i}`} className="iwk-f off" style={{ gridColumn: p.i + 2, gridRow: row }} title="Unblock this day to add hours here">
              Away
            </span>
          );
        return (
          <button
            key={`${name}-f${p.i}`}
            type="button"
            className={`iwk-f ${on ? 'pick' : ''}`.trim()}
            style={{ gridColumn: p.i + 2, gridRow: row }}
            onPointerDown={(event) => startNew(event, dow, p.i)}
            onClick={(event) => {
              if (event.detail === 0) addWindow(dow, p.i, p.i);
            }}
            disabled={busy}
            aria-label={`Add office hours ${name} ${to12(p.startTime)} to ${to12(p.endTime)}`}
          >
            {on ? (p.i === picking.from ? range12(SLOTS[picking.from].startTime, SLOTS[picking.to].endTime) : '') : 'Free'}
          </button>
        );
      }),
      ...groups.map((g) => {
        const classes = g.items.filter((x) => x.kind === 'class');
        const windows = g.items.filter((x) => x.kind === 'hours');
        const clash = classes.length > 1 || (classes.length > 0 && windows.length > 0) || windows.length > 1;
        const tone = clash ? 'x' : windows.length ? 'oh' : TONE[classes[0].item.type] || '';
        return (
          <div
            key={`${name}-${g.from}-${g.to}-${g.items.map((x) => x.item.key).join('-')}`}
            className={`iwk-c ${tone}`}
            style={{ gridColumn: `${g.from + 2} / ${g.to + 3}`, gridRow: row }}
          >
            {classes.map(({ item: t }) => (
              <span key={t.key} className="iwk-cl">
                <b>{t.code}</b>
                <span className="iwk-m">{[t.group, t.room].filter(Boolean).join(' · ')}</span>
              </span>
            ))}
            {windows.map(({ item: r }) => {
              const i = rows.findIndex((x) => x.key === r.key);
              return (
                <HoursItem
                  key={r.key}
                  row={r}
                  booked={bookedIn(r, bookedThatDay)}
                  selected={r.key === selected}
                  bad={Object.keys(problems[i] || {}).length > 0}
                  clash={clashesOf(r, teaching).length > 0}
                  onPick={() => setSelected(r.key)}
                  onGrab={startResize(r)}
                  onRemove={() => remove(r.key)}
                />
              );
            })}
          </div>
        );
      }),
      away ? <span key={`${name}-away`} className="iwk-away" style={{ gridColumn: '2 / 7', gridRow: row }} aria-hidden="true"></span> : null
    ];
  };

  return (
    <>
      <form className="iow" onSubmit={submit} noValidate>
        <Window id="office-hours" title="Your office hours" icon="clock" bodyClassName="win-b col iow-b">
          <ErrorSummary ref={summaryRef} fieldErrors={tried ? fieldErrors : []} messages={[error]} />
          <div className="iow-top">
            <Field
              id="iow-location"
              label="Room"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              error={locationError}
              placeholder="e.g. C7.215"
              help="Changing it moves every upcoming appointment to the new room, and the students are told."
              autoComplete="off"
              maxLength={260}
              disabled={busy}
            />
            <div className="row iow-nav" role="group" aria-label="Week shown">
              <button
                type="button"
                className="btn sm"
                onClick={() => setWeekFrom((w) => addDays(w, -7))}
                disabled={weekFrom <= thisWeek}
                aria-label="Earlier week"
              >
                ‹
              </button>
              <span className="iow-range">{rangeTitle(weekFrom, weekEnd)}</span>
              <button
                type="button"
                className="btn sm"
                onClick={() => setWeekFrom((w) => addDays(w, 7))}
                disabled={weekFrom >= lastWeek}
                aria-label="Later week"
              >
                ›
              </button>
              <button type="button" className="btn sm" onClick={() => setWeekFrom(thisWeek)} disabled={weekFrom === thisWeek}>
                {weekFrom === thisWeek ? 'This week' : 'Back to this week'}
              </button>
            </div>
          </div>

          <div className="iow-main">
            <div className="iwk-scroll">
              <div ref={gridRef} className="iwk" onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} role="group" aria-label="Your week">
                <span className="iwk-h" style={{ gridColumn: 1, gridRow: 1 }}>
                  Day
                </span>
                {SLOTS.map((p) => (
                  <span
                    key={p.label}
                    ref={(el) => {
                      headRefs.current[p.i] = el;
                    }}
                    className="iwk-h"
                    style={{ gridColumn: p.i + 2, gridRow: 1 }}
                  >
                    {p.label}
                    <small>{range12(p.startTime, p.endTime)}</small>
                  </span>
                ))}
                {DAYS.map(dayRow)}
              </div>
              {fridays.length > 0 && (
                <p className="help iwk-fri">
                  Friday:{' '}
                  {fridays.map((r) => (
                    <button key={r.key} type="button" className="iow-link" onClick={() => setSelected(r.key)}>
                      {range12(r.startTime, r.endTime)}
                    </button>
                  ))}
                </p>
              )}
            </div>

            <aside className="iow-side">
              {current ? (
                <Inspector
                  row={current}
                  problems={
                    tried
                      ? problems[currentIndex]
                      : problems[currentIndex].startTime?.startsWith('Overlaps')
                        ? { startTime: problems[currentIndex].startTime }
                        : {}
                  }
                  date={dateOf(current.dayOfWeek)}
                  booked={bookedIn(current, live.filter((a) => dateKey(a.startAt) === dateOf(current.dayOfWeek)))}
                  clashes={clashesOf(current, teaching)}
                  disabled={busy}
                  onChange={(next) => update(current.key, next)}
                  onRemove={() => remove(current.key)}
                  onDone={() => setSelected('')}
                />
              ) : (
                <Tips
                  away={awayList}
                  marks={marks}
                  canAdd={rows.length < MAX_WINDOWS && !busy}
                  onAdd={add}
                  onJump={(d) => setWeekFrom(weekStart(d) > lastWeek ? lastWeek : weekStart(d))}
                  onToggle={toggle}
                />
              )}
            </aside>
          </div>

          <div className="row iow-legend" aria-label="Key">
            {teaches && (
              <>
                <span>
                  <i className="iow-k c" aria-hidden="true" />
                  Lecture
                </span>
                <span>
                  <i className="iow-k t" aria-hidden="true" />
                  Tutorial
                </span>
                <span>
                  <i className="iow-k l" aria-hidden="true" />
                  Lab
                </span>
              </>
            )}
            <span>
              <i className="iow-k oh" aria-hidden="true" />
              Office hours
            </span>
            <span>
              <i className="iow-k x" aria-hidden="true" />
              Away
            </span>
            {teachingNote && <span className="mut">{teachingNote}</span>}
            <span className="sp" />
            <span className="mut">{rows.length ? `${plural(weekly, 'appointment', 'appointments')} a week` : 'No office hours yet'}</span>
          </div>

          <div className={`row ap-savebar iow-save ${dirty ? 'dirty' : ''}`.trim()} role="region" aria-label="Save office hours">
            <span className="ap-savebar-t" aria-live="polite">
              {dirty ? (
                <>
                  <i className="ic ic-warn" aria-hidden="true" />
                  {isNew ? 'Not published yet.' : changeText}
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
            <button type="submit" className={`btn ${dirty || isNew ? 'pri' : ''}`.trim()} disabled={busy || (!dirty && !isNew) || (isNew && rows.length === 0)}>
              {busy ? 'Saving…' : isNew ? (rows.length === 0 ? 'Add hours to publish' : 'Publish office hours') : dirty ? 'Save changes' : 'No changes'}
            </button>
          </div>
        </Window>
      </form>

      {confirming && (
        <ActionModal
          title={`Block ${plural(toBlock.length, 'day', 'days')}?`}
          icon="lock"
          intro={`${plural(hit.length, 'appointment is', 'appointments are')} booked on ${toBlock.length === 1 ? 'that day' : 'those days'} and will be cancelled:`}
          messageLabel="Message to the students"
          placeholder="Optional. Left empty, they are told you are unavailable and asked to book another day."
          happens={[
            { kind: 'n', text: `Nobody can book ${toBlock.map(dayDate).join(', ')}` },
            { kind: 'n', text: `${plural(hit.length, 'appointment is', 'appointments are')} cancelled and the students notified` },
            ...(hoursDirty ? [{ kind: 'd', text: 'Your other changes are saved too' }] : []),
            { kind: 'd', text: 'You can unblock a day later' }
          ]}
          confirmLabel={`Save and cancel ${hit.length}`}
          busyLabel="Saving…"
          danger
          onConfirm={async (message) => {
            setConfirming(false);
            await run(message);
          }}
          onClose={() => setConfirming(false)}
        >
          <ul className="ap-away-hit">
            {hit.map((a) => (
              <li key={a.id}>
                <b>{`${dayDate(dateKey(a.startAt))} · ${range12(clockOf(a.startAt), clockOf(a.endAt))}`}</b> {a.student?.fullName}
                {a.note ? <span className="mut"> · “{a.note}”</span> : null}
              </li>
            ))}
          </ul>
        </ActionModal>
      )}
    </>
  );
}

const SHORT_TYPE = { Lecture: 'Lecture', Tutorial: 'Tutorial', Lab: 'Lab' };

function toTeaching(sessions) {
  return (sessions || [])
    .map((s, i) => ({
      key: `t${i}-${s.offeringId}-${s.type}-${s.group}-${s.day}`,
      dayOfWeek: DAY_NAMES.indexOf(s.day),
      start: toMinutes(s.startTime),
      end: toMinutes(s.endTime),
      code: s.courseCode,
      type: s.type,
      room: s.room,
      group: `${SHORT_TYPE[s.type] || s.type || ''} ${s.group ?? ''}`.trim(),
      label: `${s.courseCode} ${String(s.type || '').toLowerCase()}`.trim()
    }))
    .filter((t) => t.dayOfWeek >= 0 && t.start != null && t.end != null);
}

const ROLE_PATH = { instructor: 'INSTRUCTOR', coordinator: 'COORDINATOR', advisor: 'ADVISOR' };

export default function OfficeHoursSetupPage() {
  const { user } = useAuth();
  const { state: from } = useLocation();
  const roleKey = getRoleKey(user);
  const teaches = roleKey === 'instructor';
  const base = `/${ROLE_PATH[roleKey] ? roleKey : 'advisor'}`;
  const hours = useLoad((signal) => appointmentsApi.officeHours({ signal }), []);
  const mine = useLoad((signal) => appointmentsApi.mine({ signal }), []);
  const classes = useTeachingLoad((signal) => loadCurrentTerm().then((t) => instructorApi.schedule(t?._id, { signal })), [], teaches);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const data = hours.status === 'ready' ? hours.data : null;
  const list = Array.isArray(mine.data) ? mine.data : [];
  const upcoming = list.filter((a) => ACTIVE.includes(a.status) && !isOver(a)).length;
  const teaching = useMemo(() => toTeaching(teaches && classes.status === 'ready' ? classes.data : []), [teaches, classes.status, classes.data]);
  const teachingNote = !teaches || classes.status === 'ready' ? '' : classes.status === 'loading' ? 'Loading your classes…' : 'Your classes could not be shown.';

  const saved = (message) => {
    if (message) setToast(message);
    hours.reload();
    mine.reload();
  };

  return (
    <Shell
      path={[ROLE_PATH[roleKey] || 'ADVISOR', 'APPOINTMENTS', 'MY_OFFICE_HOURS']}
      backTo={from?.pick && teaches ? `${base}/schedule` : `${base}/appointments`}
      help="Drag across a day to add office hours, click them to edit, and click a day to block it. Save when you are done."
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
        <Window title="Your office hours" icon="clock">
          <Loading what="your office hours" />
        </Window>
      )}
      {hours.status === 'error' && <LoadFailed what="your office hours" error={hours.error} onRetry={hours.reload} />}
      {hours.status === 'ready' && <OfficeWeek hours={data} appointments={list} teaching={teaching} teaches={teaches} teachingNote={teachingNote} pick={from?.pick} onSaved={saved} />}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
