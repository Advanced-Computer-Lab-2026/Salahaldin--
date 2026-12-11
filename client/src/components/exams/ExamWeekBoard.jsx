import { useMemo, useState } from 'react';
import { DAY_NAMES, addDays, daysBetween, plural, range12, rangeTitle, weekStart, weekdayOf } from '../../utils/appointments.js';
import '../../pages/appointments/OfficeHoursWeek.css';
import '../../pages/appointments/Appointments.css';
import './ExamWeekBoard.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (key) => `${Number(key.slice(8))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const sittingKey = (e) => `${e.startTime}-${e.endTime}`;

// A student's exams laid out like the week of free times in "Book an appointment": one GUC week at a time (Saturday to
// Thursday, and Friday only when an exam falls on it), a row per day, and a column per sitting time the student has an
// exam at. Each exam sits in its day and time as a card: course, rooms, when its second-chance midterm is (a Winter or
// Spring final), and a marker when it clashes. Earlier / Later move between the weeks of the exam period.
//   exams: [{ examId, type, label, course: { courseCode, courseName }, date, session, startTime, endTime, rooms,
//             secondChance: { startTime, endTime } | null, flags: { clash, overloadDay } }]   (GET /api/examSchedules/mine)
//   today: "YYYY-MM-DD" in Cairo
//   focusDate: the day whose week opens first (the next exam)
// Give it a new `key` when the exam list is replaced (another period), so it opens on the right week again.
export default function ExamWeekBoard({ exams, today, focusDate, label = 'My exams by day and time' }) {
  const firstWeek = useMemo(() => weekStart(exams.reduce((min, e) => (e.date < min ? e.date : min), exams[0].date)), [exams]);
  const lastWeek = useMemo(() => weekStart(exams.reduce((max, e) => (e.date > max ? e.date : max), exams[0].date)), [exams]);
  const [week, setWeek] = useState(() => {
    const start = weekStart(focusDate || exams[0].date);
    return start < firstWeek ? firstWeek : start > lastWeek ? lastWeek : start;
  });

  // The sitting times of the whole period, so a column keeps its place from week to week.
  const columns = useMemo(() => {
    const map = new Map();
    exams.forEach((e) => {
      if (!map.has(sittingKey(e))) map.set(sittingKey(e), { key: sittingKey(e), startTime: e.startTime, endTime: e.endTime });
    });
    return [...map.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [exams]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const weekEnd = days[6];
  const inWeek = exams.filter((e) => e.date >= week && e.date <= weekEnd);
  const byCell = new Map();
  inWeek.forEach((e) => {
    const k = `${e.date}|${sittingKey(e)}`;
    if (!byCell.has(k)) byCell.set(k, []);
    byCell.get(k).push(e);
  });
  // Friday (the weekend) gets a row only when an exam falls on it, so a normal week stays six rows tall.
  const shown = days.filter((key) => weekdayOf(key) !== 5 || inWeek.some((e) => e.date === key));
  const several = firstWeek !== lastWeek;
  const min = 160;

  return (
    <div className="col ap-board ew-board">
      <div className="row ap-board-h">
        {several && (
          <button type="button" className="btn sm" onClick={() => setWeek(addDays(week, -7))} disabled={week <= firstWeek} aria-label="Previous week">
            <i className="ic ic-left" aria-hidden="true" />
            Earlier
          </button>
        )}
        <span className="ap-board-t" aria-live="polite">
          <b className="px">{rangeTitle(week, weekEnd)}</b>
          <span className="mut">{inWeek.length === 0 ? 'No exams this week' : plural(inWeek.length, 'exam', 'exams') + ' this week'}</span>
        </span>
        {several && (
          <button type="button" className="btn sm" onClick={() => setWeek(addDays(week, 7))} disabled={week >= lastWeek} aria-label="Next week">
            Later
            <i className="ic ic-left ap-flip" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="iwk-scroll">
        <div className="iwk ap-grid" role="table" aria-label={label} style={{ gridTemplateColumns: `150px repeat(${columns.length}, minmax(${min}px, 1fr))`, minWidth: 150 + columns.length * min }}>
          <div role="row" className="ap-grid-row">
            <span className="iwk-h" role="columnheader" style={{ gridColumn: 1, gridRow: 1 }}>
              Day
            </span>
            {columns.map((c, i) => (
              <span key={c.key} className="iwk-h" role="columnheader" style={{ gridColumn: i + 2, gridRow: 1 }}>
                {range12(c.startTime, c.endTime)}
              </span>
            ))}
          </div>
          {shown.map((key, r) => {
            const past = daysBetween(today, key) < 0;
            const isToday = key === today;
            const overload = inWeek.some((e) => e.date === key && e.flags?.overloadDay);
            const row = r + 2;
            return (
              <div key={key} role="row" className="ap-grid-row">
                <div className={`iwk-d ap-grid-d ${isToday ? 'today' : ''}`.trim()} role="rowheader" style={{ gridColumn: 1, gridRow: row }}>
                  <b>{DAY_NAMES[weekdayOf(key)]}</b>
                  <span>{shortDate(key)}</span>
                  {(isToday || past) && <small>{isToday ? 'Today' : 'Passed'}</small>}
                  {overload && <small>Too many exams</small>}
                </div>
                {columns.map((c, i) => {
                  const here = byCell.get(`${key}|${c.key}`) || [];
                  return (
                    <div
                      key={c.key}
                      role="cell"
                      className={`ap-cell ${here.length ? 'has ew-plain' : 'past'}`}
                      style={{ gridColumn: i + 2, gridRow: row }}
                    >
                      {here.map((e) => (
                        <div key={`${e.examId}-${e.type}`} className={`ap-slot ew-exam${e.flags?.clash ? ' clash' : ''}`}>
                          <b>{e.course?.courseCode}</b>
                          <span className="ew-name">{e.course?.courseName}</span>
                          {e.flags?.clash && <span className="ew-tag bad">Clash</span>}
                          <small>{e.rooms?.length ? e.rooms.join(', ') : 'Rooms not set yet'}</small>
                          {e.secondChance && (
                            <small className="ew-sc">Missed the midterm? Second chance {range12(e.secondChance.startTime, e.secondChance.endTime)}, same day</small>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
