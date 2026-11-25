import { DAYS, PERIODS } from '../../utils/offerings.js';

const SHORT = { Saturday: 'Sat', Sunday: 'Sun', Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu' };
const MARK = { Prefer: ['ok', '✓', 'prefer'], Avoid: ['no', '✕', 'avoid'] };

export default function WeekPlanner({ term, days = {}, periods = {}, dayOff, small = false, label = 'The week as your advisor sees it' }) {
  return (
    <div className={`planner ${small ? 'sm' : ''}`.trim()} role="group" aria-label={label}>
      <div className="pl-top">
        <span>{term || 'This term'}</span>
        <span>Saturday to Thursday</span>
      </div>
      <div className="pl-days">
        {DAYS.map((day) => {
          const [tone, mark, word] = MARK[days[day]] || ['', '–', small ? 'no pref.' : 'no preference'];
          const off = dayOff === day;
          return (
            <div key={day} className={['pl-d', tone, off ? 'off' : ''].filter(Boolean).join(' ')} aria-label={`${day}: ${off ? 'day off, ' : ''}${word}`}>
              <b>{SHORT[day]}</b>
              <span className="pl-m" aria-hidden="true">
                {mark}
              </span>
              <span className="pl-t" aria-hidden="true">
                {off ? 'day off' : word}
              </span>
            </div>
          );
        })}
      </div>
      <div className="pl-per">
        <span className="pl-k">Periods</span>
        {PERIODS.map((p) => {
          const [tone, , word] = MARK[periods[p.label]] || ['', '', 'no preference'];
          return (
            <span key={p.label} className={['pl-p', tone].filter(Boolean).join(' ')} aria-label={`${p.label} period: ${word}`}>
              {p.label}
            </span>
          );
        })}
      </div>
      <div className="pl-legend" aria-hidden="true">
        <span>
          <i className="ok" />
          Prefer
        </span>
        <span>
          <i className="no" />
          Avoid
        </span>
        <span>
          <i />
          No preference
        </span>
      </div>
    </div>
  );
}

export function ChoicesSummary({ rows = [], footer, small = false, label = 'Your choices' }) {
  return (
    <div className={`psum ${small ? 'sm' : ''}`.trim()} role="group" aria-label={label}>
      {rows
        .filter(([, value]) => value != null && value !== '')
        .map(([key, value]) => (
          <div key={key} className="ps-r">
            <span className="k">{key}</span>
            <span>{value}</span>
          </div>
        ))}
      {footer && <div className="ps-f">{footer}</div>}
    </div>
  );
}
