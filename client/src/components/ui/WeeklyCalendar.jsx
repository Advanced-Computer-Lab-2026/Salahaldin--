import { DAYS, PERIODS } from '../../utils/offerings.js';
import './WeeklyCalendar.css';

const STEP = 15;
const KIND = { Lecture: 'c', Tutorial: 't', Lab: 'l' };
const SHORT = { Saturday: 'Sat', Sunday: 'Sun', Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu' };
const MAX_UNITS = 56;

const minutes = (time) => {
  const [h, m] = String(time || '').split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : null;
};

function groupText(s) {
  if (s.groupNumber == null || s.groupNumber === '') return s.type;
  return s.type === 'Lecture' ? `Lecture · Group ${s.groupNumber}` : `${s.type} ${s.groupNumber}`;
}

function clusters(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start || a.end - b.end);
  const out = [];
  sorted.forEach((s) => {
    const last = out[out.length - 1];
    if (last && s.start < last.end) {
      last.items.push(s);
      last.end = Math.max(last.end, s.end);
    } else {
      out.push({ start: s.start, end: s.end, items: [s] });
    }
  });
  return out;
}

export default function WeeklyCalendar({ label = 'Weekly schedule', sessions = [], compact = false }) {
  const periods = PERIODS.map((p) => ({ ...p, start: minutes(p.startTime), end: minutes(p.endTime) }));
  const timed = sessions
    .map((s) => ({ ...s, start: minutes(s.startTime), end: minutes(s.endTime) }))
    .filter((s) => DAYS.includes(s.day) && s.start != null && s.end != null && s.end > s.start);
  const undated = sessions.filter((s) => !timed.some((t) => t.key === s.key));

  const first = Math.floor(Math.min(periods[0].start, ...timed.map((s) => s.start)) / STEP) * STEP;
  let last = Math.ceil(Math.max(periods[periods.length - 1].end, ...timed.map((s) => s.end)) / STEP) * STEP;
  if ((last - first) / STEP > MAX_UNITS) last = first + MAX_UNITS * STEP;
  const units = (last - first) / STEP;
  const col = (time, edge) => {
    const unit = Math.round((Math.min(Math.max(time, first), last) - first) / STEP);
    return edge === 'end' ? `wkb-${unit + 2}` : `wka-${unit + 2}`;
  };
  const place = (start, end, row) => `${col(start)} ${col(end, 'end')} wkr-${row}`;
  const dayName = (day) => (compact ? SHORT[day] : day);

  return (
    <div className="wk-scroll">
      <div className={`wk wkt wku-${units} ${compact ? 'sm' : 'full'}`} role="table" aria-label={label}>
        <span className="h wka-1 wkr-1" role="columnheader">
          Day
        </span>
        {periods.map((p) => (
          <span key={p.label} className={`h ${place(p.start, p.end, 1)}`} role="columnheader">
            {p.label}
            {!compact && <small>{`${p.startTime}–${p.endTime}`}</small>}
          </span>
        ))}
        {DAYS.map((day, index) => {
          const row = index + 2;
          const mine = timed.filter((s) => s.day === day);
          if (mine.length === 0) {
            return [
              <span key={`${day}-h`} className={`h d wka-1 wkr-${row}`} role="rowheader">
                {dayName(day)}
              </span>,
              <span key={`${day}-off`} className={`off wka-2 wkb-${units + 2} wkr-${row}`} role="cell">
                Day off
              </span>
            ];
          }
          const groups = clusters(mine);
          const free = periods.filter((p) => !groups.some((g) => g.start < p.end && g.end > p.start));
          const cells = [
            ...free.map((p) => ({ kind: 'free', start: p.start, end: p.end, key: `${day}-f-${p.label}` })),
            ...groups.map((g) => ({ kind: 'busy', start: g.start, end: g.end, items: g.items, key: `${day}-${g.items.map((s) => s.key).join('-')}` }))
          ].sort((a, b) => a.start - b.start);
          return [
            <span key={`${day}-h`} className={`h d wka-1 wkr-${row}`} role="rowheader">
              {dayName(day)}
            </span>,
            ...cells.map((cell) => {
              if (cell.kind === 'free') {
                return (
                  <span key={cell.key} className={`f ${place(cell.start, cell.end, row)}`} role="cell">
                    Free
                  </span>
                );
              }
              const clash = cell.items.length > 1 || cell.items.some((s) => s.clash);
              const tone = clash ? 'x' : KIND[cell.items[0].type] || '';
              return (
                <span key={cell.key} className={`${tone} ${place(cell.start, cell.end, row)}`.trim()} role="cell">
                  {cell.items.map((s) => {
                    const offPeriod = !periods.some((p) => p.start === s.start && p.end === s.end);
                    return (
                      <span key={s.key} className="wk-s">
                        <b>
                          {s.code}
                          {clash ? ' · Clash' : ''}
                        </b>
                        {!compact && s.name && <span className="wk-n">{s.name}</span>}
                        <span className="wk-m">{[groupText(s), s.room].filter(Boolean).join(' · ')}</span>
                        {offPeriod && <span className="wk-t">{`${s.startTime}–${s.endTime}`}</span>}
                      </span>
                    );
                  })}
                </span>
              );
            })
          ];
        })}
      </div>
      {undated.length > 0 && (
        <p className="mut wk-out">
          Without a time: {undated.map((s) => [s.code, groupText(s), s.day].filter(Boolean).join(' ')).join(', ')}
        </p>
      )}
    </div>
  );
}
