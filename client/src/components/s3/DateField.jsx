import { useEffect, useRef, useState } from 'react';

/*
 * Retro date field: a typed DD/MM/YYYY box plus a calendar button on the far right.
 * The pop-up opens on the month view (arrows change the year); picking a month shows the day view
 * (arrows change the month; the month label goes back to months). Weeks start on Saturday.
 * value / onChange use "YYYY-MM-DD" (the form's input format); '' when empty or not a real date.
 */
const DOW = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const toDmy = (v) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : '');
export function parseDmy(text) {
  const t = String(text).trim();
  if (!t) return '';
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  let y;
  let mo;
  let d;
  if (m) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return iso(y, mo - 1, d);
}

function Calendar({ value, onPick, onClose }) {
  const today = new Date();
  const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());
  const base = value ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, 1) : today;
  const [view, setView] = useState('months');
  const [y, setY] = useState(base.getFullYear());
  const [m, setM] = useState(base.getMonth());
  const boxRef = useRef(null);

  useEffect(() => {
    boxRef.current?.querySelector('[tabindex="0"]')?.focus();
  }, [view, y, m]);

  const step = (dir) => {
    if (view === 'months') setY((v) => v + dir);
    else {
      const nm = m + dir;
      setM((nm + 12) % 12);
      if (nm < 0) setY((v) => v - 1);
      if (nm > 11) setY((v) => v + 1);
    }
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (view === 'days') setView('months');
      else onClose(true);
    }
  };
  const cells = [];
  if (view === 'days') {
    const lead = (new Date(y, m, 1).getDay() + 1) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    for (let i = 0; i < 42; i += 1) {
      const d = i - lead + 1;
      cells.push(d >= 1 && d <= days ? d : null);
    }
  }
  const rows = [];
  for (let r = 0; r < 6 && view === 'days'; r += 1) rows.push(cells.slice(r * 7, r * 7 + 7));
  const focusDay = value && Number(value.slice(0, 4)) === y && Number(value.slice(5, 7)) - 1 === m ? Number(value.slice(8, 10)) : 1;

  return (
    <div ref={boxRef} className="win dpop" role="dialog" aria-label="Choose a date" onKeyDown={onKey}>
      <div className="win-t">
        <span className="t">{view === 'months' ? 'Pick a month' : 'Pick a day'}</span>
      </div>
      <div className="dp-nav">
        <button type="button" className="btn sm" aria-label={view === 'months' ? 'Previous year' : 'Previous month'} onClick={() => step(-1)}>
          <i className="ic ic-left" aria-hidden="true" />
        </button>
        {view === 'months' ? (
          <b aria-live="polite">{y}</b>
        ) : (
          <button type="button" className="dp-up" aria-label={`${MONTHS[m]} ${y}, back to the months`} onClick={() => setView('months')}>
            {MONTHS[m].slice(0, 3)} {y}
          </button>
        )}
        <button type="button" className="btn sm" aria-label={view === 'months' ? 'Next year' : 'Next month'} onClick={() => step(1)}>
          <i className="ic ic-fwd" aria-hidden="true" />
        </button>
      </div>
      {view === 'months' ? (
        <div className="dp-months">
          {MONTHS.map((name, i) => {
            const sel = value && Number(value.slice(0, 4)) === y && Number(value.slice(5, 7)) - 1 === i;
            const now = today.getFullYear() === y && today.getMonth() === i;
            return (
              <button
                key={name}
                type="button"
                className={`dp-m${sel ? ' sel' : ''}${now ? ' today' : ''}`}
                tabIndex={i === m ? 0 : -1}
                aria-label={`${name} ${y}`}
                onClick={() => {
                  setM(i);
                  setView('days');
                }}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="dp-grid" role="grid">
          <div className="dp-row" role="row">
            {DOW.map((d) => (
              <span key={d} className="dp-dow" role="columnheader">
                {d}
              </span>
            ))}
          </div>
          {rows.map((r, ri) => (
            <div className="dp-row" role="row" key={ri}>
              {r.map((d, ci) =>
                d ? (
                  <span role="gridcell" key={ci}>
                    <button
                      type="button"
                      className={`dp-d${value === iso(y, m, d) ? ' sel' : ''}${todayIso === iso(y, m, d) ? ' today' : ''}`}
                      tabIndex={d === focusDay ? 0 : -1}
                      aria-label={`${d} ${MONTHS[m]} ${y}`}
                      onClick={() => onPick(iso(y, m, d))}
                    >
                      {d}
                    </button>
                  </span>
                ) : (
                  <span key={ci} className="dp-pad" role="gridcell" />
                )
              )}
            </div>
          ))}
        </div>
      )}
      <div className="dp-foot">
        <button type="button" className="btn sm" onClick={() => onPick(todayIso)}>
          Today
        </button>
        <span className="sp" />
        <button type="button" className="btn sm" onClick={() => onClose(true)}>
          Close
        </button>
      </div>
    </div>
  );
}

export default function DateField({ id, label, value, onChange, onBlur, error, help }) {
  const [text, setText] = useState(toDmy(value));
  const [bad, setBad] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    if (parseDmy(text) !== value) setText(toDmy(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const commit = () => {
    const parsed = parseDmy(text);
    setBad(parsed === null);
    onChange(parsed === null ? '' : parsed);
    onBlur?.();
  };
  const shown = bad ? 'Enter the date as DD/MM/YYYY, for example 05/02/2028.' : error;
  const describedBy = [help ? `${id}-help` : null, shown ? `${id}-err` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${shown ? ' err' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="dp s3-dp" ref={wrapRef}>
        <input
          id={id}
          className="dp-in"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          value={text}
          aria-invalid={Boolean(shown)}
          aria-describedby={describedBy}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            const parsed = parseDmy(next);
            if (parsed) {
              setBad(false);
              if (parsed !== value) onChange(parsed);
            }
          }}
          onBlur={commit}
        />
        <button ref={btnRef} type="button" className="dp-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={`Choose ${label.toLowerCase()} from a calendar`} onClick={() => setOpen((o) => !o)}>
          <i className="ic ic-cal" aria-hidden="true" />
        </button>
        {open && (
          <Calendar
            value={parseDmy(text) || value}
            onPick={(v) => {
              setText(toDmy(v));
              setBad(false);
              setOpen(false);
              onChange(v);
              onBlur?.();
              btnRef.current?.focus();
            }}
            onClose={(refocus) => {
              setOpen(false);
              if (refocus) btnRef.current?.focus();
            }}
          />
        )}
      </div>
      {help && (
        <span id={`${id}-help`} className="help">
          {help}
        </span>
      )}
      {shown && (
        <span id={`${id}-err`} className="msg-err">
          <i className="ic ic-warn" aria-hidden="true" />
          {shown}
        </span>
      )}
    </div>
  );
}
