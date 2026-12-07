import { DAY_SHORT, addDays, clock12, clockOf, dateKey, daysBetween, longDate, rangeTitle, weekdayOf } from '../../utils/appointments.js';

// One GUC week (Saturday to Friday) of bookable times: a column per day, a button per free time. Used by the
// student to book or move a request, and by a host to move a confirmed appointment.
//   slots: [{ date, startTime, endTime, startAt, ... }] of this week only
//   blocked: Set of blocked YYYY-MM-DD dates (shown as "Unavailable"), optional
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
  // Friday (the weekend) gets a column only when it has times, so a normal week stays six columns wide.
  const shown = days.filter((key) => weekdayOf(key) !== 5 || byDay.get(key).length > 0);
  const total = slots.length;
  const weekEnd = days[6];

  return (
    <div className="col ap-board" role="group" aria-label={label}>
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
        <div className={`ap-week ${status === 'loading' ? 'busy' : ''}`.trim()} style={{ '--ap-cols': shown.length }} aria-busy={status === 'loading'}>
          {shown.map((key) => {
            const list = byDay.get(key);
            const past = daysBetween(today, key) < 0;
            const isToday = key === today;
            const off = blocked?.has(key);
            const here = Boolean(current) && dateKey(current.startAt) === key;
            return (
              <div key={key} className={`ap-day ${isToday ? 'today' : ''} ${past ? 'past' : ''}`.trim()} role="group" aria-label={longDate(key)}>
                <div className="ap-day-h">
                  <b>{DAY_SHORT[weekdayOf(key)]}</b>
                  <span>{Number(key.slice(8))}</span>
                  {isToday && <small>Today</small>}
                </div>
                <div className="ap-day-b">
                  {status === 'loading' ? (
                    <span className="ap-none" aria-hidden="true">
                      …
                    </span>
                  ) : list.length > 0 || here ? (
                    [...list, ...(here ? [{ current: true, startAt: new Date(current.startAt).toISOString() }] : [])]
                      .sort((a, b) => a.startAt.localeCompare(b.startAt))
                      .map((slot) => {
                        if (slot.current) {
                          return (
                            <span key="current" className="ap-slot now" title="The appointment's current time">
                              {clock12(clockOf(current.startAt))}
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
                            aria-label={`${longDate(slot.date)}, ${clock12(slot.startTime)} to ${clock12(slot.endTime)}`}
                            onClick={() => onSelect(on ? null : slot)}
                          >
                            {clock12(slot.startTime)}
                            <small>{clock12(slot.endTime)}</small>
                          </button>
                        );
                      })
                  ) : (
                    <span className="ap-none">{off ? 'Unavailable' : past ? 'Past' : '—'}</span>
                  )}
                </div>
              </div>
            );
          })}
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
