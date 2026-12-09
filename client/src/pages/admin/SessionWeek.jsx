import { useState } from 'react';
import Field from '../../components/ui/Field.jsx';
import { clock12, range12, toMinutes } from '../../utils/appointments.js';
import { DAY_END, DAY_START, MAX_SESSION_MINUTES, MIN_BREAK_MINUTES, MIN_SESSION_MINUTES } from '../../utils/examPeriods.js';

const WEEK = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86400000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const saturdayOf = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 1) % 7));
const short = (day) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const lengthText = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);
const timeText = (s) => (toMinutes(s.startTime) != null && toMinutes(s.endTime) != null ? range12(s.startTime, s.endTime) : 'Set the time');

export default function SessionWeek({
  sessions,
  startDate,
  endDate,
  holidays = [],
  errors = [],
  showKind,
  kindLabels,
  canSecondChance,
  canAdd,
  selected = -1,
  onSelect,
  onChange,
  onAdd,
  labelFor,
  onRemove,
  readOnly = false
}) {
  const hasDates = Boolean(startDate && endDate && startDate <= endDate);
  const first = hasDates ? saturdayOf(startDate) : null;
  const last = hasDates ? saturdayOf(endDate) : null;
  const [week, setWeek] = useState(first);
  const shown = hasDates ? (week && week >= first && week <= last ? week : first) : null;
  const holidayOn = new Map(holidays.map((h) => [h.date, h.label]));
  const cols = sessions.length + (readOnly || !canAdd ? 0 : 1);

  const head = (s, i) => {
    const bad = Object.keys(errors[i] || {}).length > 0;
    const a = toMinutes(s.startTime);
    const b = toMinutes(s.endTime);
    const inner = (
      <>
        <b>{`Session ${i + 1}${s.kind === 'SecondChance' ? ' · 2nd chance' : ''}`}</b>
        <small>{timeText(s)}</small>
        {a != null && b != null && b > a && <em>{lengthText(b - a)}</em>}
      </>
    );
    if (readOnly) return <span key={`h${i}`} className="xw-h">{inner}</span>;
    return (
      <button
        key={`h${i}`}
        type="button"
        id={`pf-ses-${i}-block`}
        className={`xw-h ${i === selected ? 'on' : ''} ${bad ? 'bad' : ''}`.replace(/\s+/g, ' ').trim()}
        onClick={() => onSelect(i === selected ? -1 : i)}
        aria-pressed={i === selected}
        aria-label={`Session ${i + 1}, ${timeText(s)}${bad ? ', has a problem' : ''}. Edit`}
      >
        {inner}
      </button>
    );
  };

  const rows = hasDates
    ? WEEK.map((name, i) => ({ name, date: addDays(shown, i) })).filter((r) => r.date >= startDate && r.date <= endDate)
    : [{ name: 'Every exam day', date: null }];

  const grid = (
    <div className="xw-scroll">
      <div className="xw" style={{ gridTemplateColumns: `150px repeat(${Math.max(cols, 1)}, minmax(150px, 1fr))` }} role="table" aria-label="Exam sessions in a week">
        <span className="xw-c xw-corner" role="columnheader">
          Day
        </span>
        {sessions.map(head)}
        {!readOnly && canAdd && (
          <button type="button" id="pf-ses-add" className="xw-h xw-add" onClick={onAdd}>
            <i className="ic ic-plus" aria-hidden="true" />
            Add session
          </button>
        )}
        {sessions.length === 0 && (readOnly || !canAdd) && <span className="xw-h">No sessions</span>}
        {rows.map((r) => {
          const holiday = r.date && holidayOn.has(r.date);
          return [
            <span key={`${r.name}-d`} className="xw-c xw-d" role="rowheader">
              <b>{r.name}</b>
              {r.date && <small>{short(r.date)}</small>}
            </span>,
            holiday ? (
              <span key={`${r.name}-x`} className={`xw-c xw-x ${holiday ? 'hol' : ''}`.trim()} style={{ gridColumn: `2 / span ${Math.max(cols, 1)}` }}>
                {`Holiday · ${holidayOn.get(r.date) || 'unnamed'}`}
              </span>
            ) : (
              [
                ...sessions.map((s, i) => (
                  <span
                    key={`${r.name}-${i}`}
                    className={`xw-c xw-s ${s.kind === 'SecondChance' ? 'sc' : 'ex'} ${i === selected ? 'on' : ''}`.replace(/\s+/g, ' ').trim()}
                  >
                    {s.label || labelFor(s.kind)}
                  </span>
                )),
                !readOnly && canAdd ? <span key={`${r.name}-add`} className="xw-c xw-s blank" /> : null,
                sessions.length === 0 && (readOnly || !canAdd) ? <span key={`${r.name}-none`} className="xw-c xw-s blank" /> : null
              ]
            )
          ];
        })}
      </div>
    </div>
  );

  const nav = hasDates && (
    <div className="row xw-nav">
      <button type="button" className="btn sm" onClick={() => setWeek(addDays(shown, -7))} disabled={shown <= first}>
        <i className="ic ic-left" aria-hidden="true" />
        Earlier
      </button>
      <span className="xw-range">
        <b>{`${short(shown)} – ${short(addDays(shown, 5))}`}</b>
        <small>Every exam day has these sessions</small>
      </span>
      <button type="button" className="btn sm" onClick={() => setWeek(addDays(shown, 7))} disabled={shown >= last}>
        Later
        <i className="ic ic-fwd" aria-hidden="true" />
      </button>
    </div>
  );

  if (readOnly) {
    return (
      <div className="col xw-wrap">
        {nav}
        {grid}
      </div>
    );
  }

  const cur = selected >= 0 ? sessions[selected] : null;
  const e = cur ? errors[selected] || {} : {};
  const edit = (patch) => {
    const next = { ...cur, ...patch };
    const list = sessions.map((s, j) => (j === selected ? next : s));
    const sorted = [...list].sort((a, b) => String(a.startTime || '99').localeCompare(String(b.startTime || '99')));
    onChange(sorted, sorted.indexOf(next));
  };

  return (
    <div className="sd">
      <div className="col xw-wrap">
        {nav}
        {grid}
      </div>
      <aside className="sd-side">
        {cur ? (
          <div className="col sd-insp" role="group" aria-label={`Session ${selected + 1}`}>
            <div className="row sd-insp-h">
              <b className="px">{`Session ${selected + 1}`}</b>
              <span className="sp" />
              <button type="button" className="btn sm" onClick={() => onSelect(-1)}>
                Done
              </button>
            </div>
            <div className="sd-two">
              <Field
                id={`pf-ses-${selected}-start`}
                label="Starts"
                type="time"
                step={300}
                min={DAY_START}
                max={DAY_END}
                value={cur.startTime}
                onChange={(ev) => edit({ startTime: ev.target.value })}
                error={e.startTime || e.row}
              />
              <Field
                id={`pf-ses-${selected}-end`}
                label="Ends"
                type="time"
                step={300}
                min={DAY_START}
                max={DAY_END}
                value={cur.endTime}
                onChange={(ev) => edit({ endTime: ev.target.value })}
                error={e.endTime}
              />
            </div>
            {showKind && (
              <Field
                id={`pf-ses-${selected}-kind`}
                label="Kind"
                as="select"
                value={cur.kind}
                onChange={(ev) => edit({ kind: ev.target.value, label: !cur.label || cur.label === labelFor(cur.kind) ? labelFor(ev.target.value) : cur.label })}
                error={e.kind}
              >
                <option value="Exam">{kindLabels.Exam}</option>
                {(canSecondChance || cur.kind === 'SecondChance') && <option value="SecondChance">{kindLabels.SecondChance}</option>}
              </Field>
            )}
            <Field
              id={`pf-ses-${selected}-label`}
              label="Label (optional)"
              value={cur.label}
              onChange={(ev) => edit({ label: ev.target.value })}
              placeholder={labelFor(cur.kind)}
              autoComplete="off"
              error={e.label}
            />
            <div>
              <button type="button" className="btn sm out-dan" onClick={() => onRemove(selected)}>
                <i className="ic ic-x" aria-hidden="true" />
                Remove session
              </button>
            </div>
          </div>
        ) : (
          <div className="col sd-tips-box">
            <ul className="sd-tips">
              <li>Click a session’s time to change it</li>
              <li>Add session for another column</li>
            </ul>
            <p className="help u-m-0">{`Sessions run between ${clock12(DAY_START)} and ${clock12(DAY_END)}, ${MIN_SESSION_MINUTES} minutes to ${
              MAX_SESSION_MINUTES / 60
            } hours each, with at least ${MIN_BREAK_MINUTES} minutes between them.`}</p>
          </div>
        )}
      </aside>
    </div>
  );
}
