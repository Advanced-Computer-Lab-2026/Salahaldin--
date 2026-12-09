import { DAY_NAMES, addDays, clock12, clockOf, dateKey, daysBetween, longDate, range12, rangeTitle, toMinutes, weekdayOf } from '../../utils/appointments.js';
import { PERIODS } from '../../utils/offerings.js';
import '../../pages/appointments/OfficeHoursWeek.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (key) => `${Number(key.slice(8))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
// The teaching period a time starts in; a time in the break between two periods goes with the one before it.
const STARTS = PERIODS.map((p) => toMinutes(p.startTime));
const periodOf = (clock) => {
  const m = toMinutes(clock);
  const i = STARTS.findLastIndex((start) => start <= m);
  return i === -1 ? 0 : i;
};

// One GUC week of bookable times, laid out like the Office hours page: a row per day (Saturday to Thursday, and
// Friday only when it has times), a column per teaching period, and in each cell a button per free time that starts
// in it. Used by the student to book or move a request, and by a host to move a confirmed appointment.
//   slots: [{ date, startTime, endTime, startAt, ... }] of this week only
//   blocked: Set of blocked YYYY-MM-DD dates (the day says "Away"), optional
export default function SlotBoard({
  label,
  weekFrom,
  slots = [],
  status = 'ready',
  error = '',
  onRetry,
  selected,
  onSelect,
  onWeek,
  canPrev = true,
  canNext = true,
  blocked,
  current = null,
  emptyHint
}) {
  const today = dateKey();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekFrom, i));
  const byDay = new Map(days.map((key) => [key, []]));
  slots.forEach((slot) => byDay.get(slot.date)?.push(slot));
  // Friday (the weekend) gets a row only when it has times, so a normal week stays six rows tall.
  const shown = days.filter((key) => weekdayOf(key) !== 5 || byDay.get(key).length > 0);
  const total = slots.length;
  const weekEnd = days[6];

  return (
    <div className="col ap-board">
      <div className="row ap-board-h">
        <button type="button" className="btn sm" onClick={() => onWeek(-7)} disabled={!canPrev || status === 'loading'} aria-label="Previous week">
          <i className="ic ic-left" aria-hidden="true" />
          Earlier
        </button>
        <span className="ap-board-t" aria-live="polite">
          <b className="px">{rangeTitle(weekFrom, weekEnd)}</b>
          <span className="mut">
            {status === 'loading'
              ? 'Looking for free times…'
              : status === 'error'
                ? 'Could not load the free times'
                : total === 0
                  ? 'No free time this week'
                  : `${total} free ${total === 1 ? 'time' : 'times'} this week`}
          </span>
        </span>
        <button type="button" className="btn sm" onClick={() => onWeek(7)} disabled={!canNext || status === 'loading'} aria-label="Next week">
          Later
          <i className="ic ic-left ap-flip" aria-hidden="true" />
        </button>
      </div>

      {status === 'error' ? (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the free times</b>
            <span>{error}</span>
            {onRetry && (
              <div>
                <button type="button" className="btn sm" onClick={onRetry}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="iwk-scroll">
          <div className={`iwk ap-grid ${status === 'loading' ? 'busy' : ''}`.trim()} role="table" aria-label={label} aria-busy={status === 'loading'}>
            <div role="row" className="ap-grid-row">
              <span className="iwk-h" role="columnheader" style={{ gridColumn: 1, gridRow: 1 }}>
                Day
              </span>
              {PERIODS.map((p, i) => (
                <span key={p.label} className="iwk-h" role="columnheader" style={{ gridColumn: i + 2, gridRow: 1 }}>
                  {p.label}
                  <small>{range12(p.startTime, p.endTime)}</small>
                </span>
              ))}
            </div>
            {shown.map((key, r) => {
              const list = byDay.get(key);
              const past = daysBetween(today, key) < 0;
              const isToday = key === today;
              const off = blocked?.has(key);
              const here = Boolean(current) && dateKey(current.startAt) === key;
              const items = [...list, ...(here ? [{ current: true, startAt: new Date(current.startAt).toISOString(), startTime: clockOf(current.startAt) }] : [])].sort((x, y) =>
                x.startAt.localeCompare(y.startAt)
              );
              const row = r + 2;
              const state = isToday ? 'Today' : past ? 'Passed' : off ? 'Away' : '';
              return (
                <div key={key} role="row" className="ap-grid-row">
                  <div
                    className={`iwk-d ap-grid-d ${isToday ? 'today' : ''} ${off ? 'away' : ''}`.replace(/\s+/g, ' ').trim()}
                    role="rowheader"
                    style={{ gridColumn: 1, gridRow: row }}
                  >
                    <b>{DAY_NAMES[weekdayOf(key)]}</b>
                    <span>{shortDate(key)}</span>
                    {state && <small>{state}</small>}
                  </div>
                  {PERIODS.map((p, i) => {
                    const inCell = items.filter((slot) => periodOf(slot.startTime) === i);
                    return (
                      <div
                        key={p.label}
                        role="cell"
                        className={`ap-cell ${inCell.length ? 'has' : past ? 'past' : status === 'loading' ? '' : 'none'}`.trim()}
                        style={{ gridColumn: i + 2, gridRow: row }}
                      >
                        {status === 'loading' ? (
                          <span className="ap-none" aria-hidden="true">
                            …
                          </span>
                        ) : inCell.length > 0 ? (
                          inCell.map((slot) => {
                            if (slot.current) {
                              return (
                                <span key="current" className="ap-slot now" title="The appointment's current time">
                                  {clock12(slot.startTime)}
                                  <small>Current</small>
                                </span>
                              );
                            }
                            const on = selected?.startAt === slot.startAt;
                            return (
                              <button
                                key={slot.startAt}
                                type="button"
                                className={`ap-slot ${on ? 'on' : ''}`.trim()}
                                aria-pressed={on}
                                title={range12(slot.startTime, slot.endTime)}
                                aria-label={`${longDate(slot.date)}, ${clock12(slot.startTime)} to ${clock12(slot.endTime)}`}
                                onClick={() => onSelect(on ? null : slot)}
                              >
                                {clock12(slot.startTime)}
                              </button>
                            );
                          })
                        ) : past ? null : (
                          <span className="ap-none">{off ? 'Away' : 'Not available'}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {status === 'ready' && total === 0 && emptyHint && <p className="help u-m-0">{emptyHint}</p>}
    </div>
  );
}

// The Saturday of this week, and how many weeks ahead the board may go.
export const firstWeek = () => {
  const today = dateKey();
  return addDays(today, -((weekdayOf(today) + 1) % 7));
};
export const WEEKS_AHEAD = 8;
