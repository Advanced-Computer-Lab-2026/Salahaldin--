import { DAYS, PERIODS } from '../../utils/offerings.js';
import './WeeklyCalendar.css';

const KIND = { Lecture: 'c', Tutorial: 't', Lab: 'l' };
const SHORT = { Saturday: 'Sat', Sunday: 'Sun', Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu' };

const minutes = (time) => {
  const [h, m] = String(time || '').split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : null;
};

function groupText(s) {
  if (s.groupNumber == null || s.groupNumber === '') return s.type;
  return s.type === 'Lecture' ? `Lecture · Group ${s.groupNumber}` : `${s.type} ${s.groupNumber}`;
}

function periodSpan(session, periods) {
  const overlap = periods.map((p) => Math.max(0, Math.min(p.end, session.end) - Math.max(p.start, session.start)));
  let picked = periods.map((p, i) => i).filter((i) => overlap[i] > 0 && overlap[i] * 2 >= periods[i].end - periods[i].start);
  if (picked.length === 0) {
    const best = Math.max(...overlap);
    if (best > 0) picked = [overlap.indexOf(best)];
    else {
      const next = periods.findIndex((p) => p.start >= session.end);
      picked = [next === -1 ? periods.length - 1 : Math.max(0, next - 1)];
    }
  }
  return { from: Math.min(...picked), to: Math.max(...picked) };
}

function clusters(list) {
  const sorted = [...list].sort((a, b) => a.from - b.from || a.to - b.to || a.start - b.start);
  const out = [];
  sorted.forEach((s) => {
    const last = out[out.length - 1];
    if (last && s.from <= last.to) {
      last.items.push(s);
      last.to = Math.max(last.to, s.to);
    } else {
      out.push({ from: s.from, to: s.to, items: [s] });
    }
  });
  return out;
}

export default function WeeklyCalendar({ label = 'Weekly schedule', sessions = [], compact = false }) {
  const periods = PERIODS.map((p) => ({ ...p, start: minutes(p.startTime), end: minutes(p.endTime) }));
  const timed = sessions
    .map((s) => ({ ...s, start: minutes(s.startTime), end: minutes(s.endTime) }))
    .filter((s) => DAYS.includes(s.day) && s.start != null && s.end != null && s.end > s.start)
    .map((s) => ({ ...s, ...periodSpan(s, periods) }));
  const undated = sessions.filter((s) => !timed.some((t) => t.key === s.key));
  const place = (from, to, row) => `wka-${from + 2} wkb-${to + 3} wkr-${row}`;
  const dayName = (day) => (compact ? SHORT[day] : day);

  return (
    <div className="wk-scroll">
      <div className={`wk wkt ${compact ? 'sm' : 'full'}`} role="table" aria-label={label}>
        <span className="h wka-1 wkr-1" role="columnheader">
          Day
        </span>
        {periods.map((p, i) => (
          <span key={p.label} className={`h ${place(i, i, 1)}`} role="columnheader">
            {p.label}
            {!compact && <small>{`${p.startTime}–${p.endTime}`}</small>}
          </span>
        ))}
        {DAYS.map((day, index) => {
          const row = index + 2;
          const head = (
            <span key={`${day}-h`} className={`h d wka-1 wkr-${row}`} role="rowheader">
              {dayName(day)}
            </span>
          );
          const mine = timed.filter((s) => s.day === day);
          if (mine.length === 0) {
            return [
              head,
              <span key={`${day}-off`} className={`off ${place(0, periods.length - 1, row)}`} role="cell">
                Day off
              </span>
            ];
          }
          const groups = clusters(mine);
          const cells = [
            ...periods.map((p, i) => ({ kind: 'free', from: i, to: i, key: `${day}-f-${p.label}` })).filter((c) => !groups.some((g) => g.from <= c.from && g.to >= c.to)),
            ...groups.map((g) => ({ kind: 'busy', from: g.from, to: g.to, items: g.items, key: `${day}-${g.items.map((s) => s.key).join('-')}` }))
          ].sort((a, b) => a.from - b.from);
          return [
            head,
            ...cells.map((cell) => {
              if (cell.kind === 'free') {
                return (
                  <span key={cell.key} className={`f ${place(cell.from, cell.to, row)}`} role="cell">
                    Free
                  </span>
                );
              }
              const clash = cell.items.length > 1 || cell.items.some((s) => s.clash);
              const tone = clash ? 'x' : KIND[cell.items[0].type] || '';
              // Optional: a session flagged `shared` (the same class as a friend's) gets a thick border and a tag.
              const shared = cell.items.some((s) => s.shared) ? 'sh' : '';
              return (
                <span key={cell.key} className={`${tone} ${shared} ${place(cell.from, cell.to, row)}`.replace(/\s+/g, ' ').trim()} role="cell">
                  {cell.items.map((s) => {
                    const offPeriod = !periods.some((p) => p.start === s.start && p.end === s.end);
                    return (
                      <span key={s.key} className="wk-s">
                        <b>
                          {s.code}
                          {clash ? ' · Clash' : ''}
                        </b>
                        {s.shared && <span className="wk-sh">Shared</span>}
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
