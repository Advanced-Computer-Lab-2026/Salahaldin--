import { useState } from 'react';

const DOW = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const monthOf = (day) => (day ? { y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 } : null);
const shift = ({ y, m }, by) => ({ y: y + Math.floor((m + by) / 12), m: (((m + by) % 12) + 12) % 12 });

function Month({ y, m, cell }) {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const lead = (first + 1) % 7;
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const days = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => iso(y, m, i + 1))];
  return (
    <div className="pc-g" role="grid" aria-label={`${MONTHS[m]} ${y}`}>
      {DOW.map((d) => (
        <span key={d} className="pc-dow" aria-hidden="true">
          {d}
        </span>
      ))}
      {days.map((day, i) => (day ? cell(day) : <span key={`b${i}`} aria-hidden="true" />))}
    </div>
  );
}

export default function PeriodCalendar({ start, end, holidays, min, max, onDates, onToggleHoliday, readOnly = false }) {
  const holidaySet = new Set(holidays.map((h) => h.date));
  const [changing, setChanging] = useState(false);
  const mode = start && end && !changing ? 'holidays' : 'dates';
  const anchor = monthOf(start) || monthOf(min) || monthOf(new Date().toISOString().slice(0, 10));
  const [view, setView] = useState(anchor);
  const inRange = (day) => start && end && day >= start && day <= end;

  const pick = (day) => {
    if (mode === 'holidays') {
      onToggleHoliday(day);
      return;
    }
    if (!start || end) onDates(day, '');
    else if (day < start) onDates(day, '');
    else {
      onDates(start, day);
      setChanging(false);
    }
  };

  const cell = (day) => {
    const friday = new Date(`${day}T00:00:00Z`).getUTCDay() === 5;
    const outside = (min && day < min) || (max && day > max);
    const range = inRange(day);
    const holiday = holidaySet.has(day);
    const edge = day === start || day === end;
    const disabled = readOnly || outside || (mode === 'holidays' ? !range || friday : friday);
    const role = day === start && day === end ? 'first and last day' : day === start ? 'first day' : day === end ? 'last day' : '';
    const what = [role, friday ? 'Friday, never an exam day' : holiday ? 'holiday' : range ? 'exam day' : outside ? 'outside the term' : ''].filter(Boolean).join(', ');
    const cls = ['pc-d', friday && 'fri', range && 'in', holiday && 'hol', edge && 'edge', day === start && 'first', day === end && 'last', outside && 'out'].filter(Boolean).join(' ');
    return (
      <button
        key={day}
        type="button"
        className={cls}
        disabled={disabled}
        onClick={() => pick(day)}
        aria-pressed={mode === 'holidays' ? holiday : edge}
        aria-label={`${day}${what ? `, ${what}` : ''}`}
      >
        {Number(day.slice(8, 10))}
        {day === start && <small>First</small>}
        {day === end && day !== start && <small>Last</small>}
      </button>
    );
  };

  const hint = readOnly
    ? null
    : mode === 'holidays'
      ? 'Click a blue day to make it a holiday. Click it again to undo.'
      : !start || end
        ? 'Click the first exam day.'
        : 'Now click the last exam day.';

  return (
    <div className={`pc ${readOnly ? 'ro' : ''}`.trim()}>
      {hint && (
        <div className="row pc-hint">
          <p className="u-m-0" aria-live="polite">
            {hint}
          </p>
          {mode === 'holidays' && (
            <button type="button" className="btn sm" onClick={() => setChanging(true)}>
              Change dates
            </button>
          )}
        </div>
      )}
      <div className="row pc-bar">
        <button type="button" className="btn sm" onClick={() => setView(shift(view, -1))} aria-label="Earlier month">
          <i className="ic ic-left" aria-hidden="true" />
        </button>
        <b className="pc-t">{`${MONTHS[view.m]} ${view.y}`}</b>
        <button type="button" className="btn sm" onClick={() => setView(shift(view, 1))} aria-label="Later month">
          <i className="ic ic-fwd" aria-hidden="true" />
        </button>
      </div>
      <Month y={view.y} m={view.m} cell={cell} />
      <div className="row pc-key" aria-hidden="true">
        <span>
          <i className="pc-k first" />
          First
        </span>
        <span>
          <i className="pc-k last" />
          Last
        </span>
        <span>
          <i className="pc-k in" />
          Exam day
        </span>
        <span>
          <i className="pc-k hol" />
          Holiday
        </span>
      </div>
    </div>
  );
}
