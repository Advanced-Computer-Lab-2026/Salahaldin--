import { Fragment } from 'react';
import { DAYS, PERIODS } from '../../utils/offerings.js';
import './WeeklyCalendar.css';

const KIND = { Lecture: 'lec', Tutorial: 'tut', Lab: 'lab' };
const TAG = { Lecture: 'LEC', Tutorial: 'TUT', Lab: 'LAB' };

/*
 * Shared weekly timetable (THEME.md 7.13): Saturday to Thursday, one row per GUC period.
 *
 * <WeeklyCalendar label="Weekly preview" sessions={[
 *       * key, type: 'Lecture', code: 'CSEN 501', name: 'Database I', room: 'H13', day: 'Sunday', startTime: '08:15', endTime: '09:45', clash: false }
 * ]} />
 *
 * A day with no sessions is marked as a day off. Two sessions in one cell are both shown, marked as a clash
 * when `clash` is set. Sessions that start outside the five periods are listed under the grid.
 */
export default function WeeklyCalendar({ label = 'Weekly schedule', sessions = [] }) {
  const periodOf = (s) => PERIODS.findIndex((p) => p.startTime === s.startTime);
  const inGrid = sessions.filter((s) => DAYS.includes(s.day) && periodOf(s) !== -1);
  const outside = sessions.filter((s) => !inGrid.includes(s));
  const isOff = (day) => !sessions.some((s) => s.day === day);

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row wrap" aria-label="Slot type legend" style={{ gap: 8 }}>
        <span className="chip blue">Lecture</span>
        <span className="chip amber">Tutorial</span>
        <span className="chip green">Lab</span>
      </div>
      <div className="cal" role="group" aria-label={label}>
        <div className="h">Time</div>
        {DAYS.map((day) => (
          <div className="h" key={day}>
            {day}
            {isOff(day) && <span className="chip amber plain">Day off</span>}
          </div>
        ))}
        {PERIODS.map((period, index) => (
          <Fragment key={period.label}>
            <div className="tm">
              <b>{period.label}</b>
              {period.startTime}–{period.endTime}
            </div>
            {DAYS.map((day) => {
              const here = inGrid.filter((s) => s.day === day && periodOf(s) === index);
              return (
                <div
                  key={day}
                  className={['c', here.length > 1 && 'col', isOff(day) && 'off'].filter(Boolean).join(' ')}
                  style={here.length > 1 ? { gap: 6 } : undefined}
                >
                  {here.map((s) => (
                    <div
                      key={s.key}
                      className={`ev ${KIND[s.type] || ''} ${s.clash ? 'clash' : ''}`.trim()}
                      style={{ cursor: 'default', ...(here.length > 1 ? { height: 'auto', minHeight: 0 } : {}) }}
                    >
                      <span className="ty">
                        {TAG[s.type]}
                        {s.clash ? ' · CLASH' : ''}
                      </span>
                      <b>{s.code}</b>
                      {s.name && <span className="ev-name">{s.name}</span>}
                      <span>
                        {s.type === 'Lecture' ? `Group ${s.groupNumber}` : `${s.type} ${s.groupNumber}`}
                        {s.room ? ` · ${s.room}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
      {outside.length > 0 && (
        <p className="mut">
          Outside the usual periods:{' '}
          {outside.map((s) => `${s.code} ${s.type.toLowerCase()} ${s.groupNumber} (${s.day} ${s.startTime}–${s.endTime})`).join(', ')}
        </p>
      )}
    </div>
  );
}
