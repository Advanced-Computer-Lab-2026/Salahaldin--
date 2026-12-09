import { useEffect, useRef, useState } from 'react';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { SHORT_DAY } from '../../utils/swap.js';
import { PERIODS } from '../../utils/offerings.js';
import EmptyState from '../../components/ui/EmptyState.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';

const TYPES = ['Lecture', 'Tutorial', 'Lab'];

export function useOfferingTypes(studentId, termId, courses) {
  const [types, setTypes] = useState({});
  const asked = useRef(new Set());
  const alive = useRef(true);
  const ids = courses
    .map((c) => c.id)
    .filter(Boolean)
    .join(',');

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    ids
      .split(',')
      .filter((id) => id && !asked.current.has(id))
      .forEach((id) => {
        asked.current.add(id);
        draftSchedulesApi
          .courseSlots(studentId, termId || undefined, id)
          .then((data) => {
            const found = TYPES.filter((type) => (data?.groups || []).some((g) => g.type === type));
            if (alive.current) setTypes((current) => ({ ...current, [id]: found }));
          })
          .catch(() => {
            asked.current.delete(id);
            if (alive.current) setTypes((current) => ({ ...current, [id]: null }));
          });
      });
  }, [studentId, termId, ids]);

  return types;
}

export function missingSlots(courses, types) {
  return courses.reduce((sum, course) => {
    const offered = types[course.id];
    if (!Array.isArray(offered)) return sum;
    return sum + offered.filter((type) => !course.parts?.[type]).length;
  }, 0);
}

const PERIOD_OF = Object.fromEntries(PERIODS.map((period) => [period.startTime, period.label]));
const PREFIX = { Lecture: 'L-', Tutorial: 'T-', Lab: '' };
const pad = (n) => String(n).padStart(2, '0');

export function slotText(part) {
  const group = part.groupNumber == null ? '?' : part.type === 'Lecture' ? part.groupNumber : pad(part.groupNumber);
  const when = part.day ? ` · ${SHORT_DAY[part.day] || part.day} ${PERIOD_OF[part.startTime] || part.startTime}` : '';
  return `${PREFIX[part.type] ?? ''}${group}${when}`;
}

export function partsShown(course, offered) {
  return TYPES.filter((type) => course.parts?.[type] || !Array.isArray(offered) || offered.includes(type));
}

export function notChosen(courses, types) {
  const counts = {};
  courses.forEach((course) => {
    const offered = types[course.id];
    if (!Array.isArray(offered)) return;
    offered.filter((type) => !course.parts?.[type]).forEach((type) => (counts[type] = (counts[type] || 0) + 1));
  });
  return Object.entries(counts).map(([type, n]) => `${n} ${type.toLowerCase()}${n === 1 ? '' : 's'} not chosen`);
}

export default function BuilderCourses({ courses, types, label, reasonOf, canChange, busy, onSlots, onRemove, empty, mode = 'all', lead }) {
  const showHours = mode !== 'slots';
  const showSlots = mode !== 'courses';
  const grid = `sbx-ct${mode === 'courses' ? ' sbx-cc' : mode === 'slots' ? ' sbx-cs' : ''}`;
  return (
    <div className="tbl sbx-tbl" role="group" aria-label={label}>
      <div className={`th ${grid}`} aria-hidden="true">
        <span>Course</span>
        {showHours && <span className="num">Hours</span>}
        {showSlots && <span>Lecture · tutorial · lab</span>}
        <span />
      </div>
      {lead && (
        <div className={`tr ro ${grid} sbc-grid sbx-lead`}>
          <span>
            <span className="nm">{lead.title}</span>
            <span className="sub">{lead.sub}</span>
          </span>
          {showHours && <span className="num">{lead.hours}</span>}
          {showSlots && <span className="mut">—</span>}
          <span className="sbx-act">{lead.tag}</span>
        </div>
      )}
      {courses.map((course) => {
        const offered = types[course.id];
        const sub = [course.name, reasonOf?.(course)].filter(Boolean).join(' · ');
        return (
          <div key={course.id || course.code} className={`tr ro ${grid} sbc-grid`}>
            <span>
              <span className="nm">{course.code}</span>
              <span className="sub">{sub}</span>
            </span>
            {showHours && <span className="num">{course.hours ?? '—'}</span>}
            {showSlots && (
              <span className="sbx-slots">
                {Array.isArray(offered) || Object.keys(course.parts || {}).length > 0 ? (
                  partsShown(course, offered).flatMap((type) => {
                    const chosen = (course.sessions || []).filter((s) => s.type === type);
                    const list = chosen.length ? chosen : course.parts?.[type] ? [course.parts[type]] : [];
                    return list.length
                      ? list.map((part, i) => (
                          <span key={`${type}-${part.slotId || i}`} className="sbx-sl">
                            <b>{type}</b>
                            <span>{slotText(part)}</span>
                          </span>
                        ))
                      : [
                          <span key={type} className="sbx-sl">
                            <b>{type}</b>
                            <span className="miss">not chosen</span>
                          </span>
                        ];
                  })
                ) : (
                  <span className="mut">Loading slots…</span>
                )}
              </span>
            )}
            <span className="sbx-act">
              {showSlots && (
                <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => onSlots(course)} disabled={Boolean(busy)}>
                  {!canChange ? 'View slots…' : mode === 'slots' ? 'Pick slots…' : 'Change slots…'}
                </button>
              )}
              {canChange && onRemove && (
                <button
                  type="button"
                  className="btn sm out-dan"
                  aria-haspopup="dialog"
                  onClick={() => onRemove(course)}
                  disabled={Boolean(busy)}
                  aria-label={`Remove ${course.code} from the draft…`}
                >
                  Remove…
                </button>
              )}
            </span>
          </div>
        );
      })}
      {courses.length === 0 && !lead && <EmptyState>{empty}</EmptyState>}
    </div>
  );
}

// Every chosen lecture, tutorial and lab of the draft's courses, for the timetable (a course can have two labs).
export function slotSessions(courses) {
  return courses.flatMap((course) => {
    const chosen = (course.sessions || []).length ? course.sessions : Object.values(course.parts || {});
    return chosen
      .filter((part) => part.day && part.startTime)
      .map((part, i) => ({
        key: `${course.id}-${part.type}-${part.slotId || i}`,
        courseId: course.id,
        type: part.type,
        code: course.code,
        name: course.name,
        room: part.room,
        day: part.day,
        startTime: part.startTime,
        endTime: part.endTime,
        groupNumber: part.groupNumber
      }));
  });
}

// "Pick the slots" as a timetable: the draft's week (days and periods, like the GUC timetable), where clicking a class
// opens its course's slot picker; under it, one button per course, so a course with nothing chosen yet can be opened
// too, marked with what is still missing.
export function SlotsTimetable({ courses, types, label, canChange, busy, onSlots, empty }) {
  if (courses.length === 0) return <EmptyState>{empty}</EmptyState>;
  const sessions = slotSessions(courses);
  const byId = new Map(courses.map((course) => [course.id, course]));
  const verb = canChange ? 'Pick slots' : 'View slots';
  return (
    <div className="col sbx-tt" role="group" aria-label={label}>
      {sessions.length ? (
        <WeeklyCalendar
          label={label}
          sessions={sessions}
          onPick={(session) => !busy && byId.get(session.courseId) && onSlots(byId.get(session.courseId))}
          pickLabel={(session) => `${session.code} ${session.type}: ${verb.toLowerCase()} for ${session.code}…`}
        />
      ) : (
        <EmptyState title="Nothing chosen yet">No lecture, tutorial or lab is chosen yet. Pick the slots of each course below.</EmptyState>
      )}
      <div className="row sbx-tt-c" role="group" aria-label={`${verb} of a course`}>
        {courses.map((course) => {
          const offered = types[course.id];
          const missing = Array.isArray(offered) ? offered.filter((type) => !course.parts?.[type]) : [];
          return (
            <button
              key={course.id || course.code}
              type="button"
              className={`btn sm ${missing.length ? 'sbx-tt-miss' : ''}`.trim()}
              aria-haspopup="dialog"
              onClick={() => onSlots(course)}
              disabled={Boolean(busy)}
              title={course.name}
            >
              {course.code}
              {missing.length > 0 && <small>{missing.map((type) => type.toLowerCase()).join(', ')} not chosen</small>}
            </button>
          );
        })}
      </div>
      <p className="help u-m-0">Click a class in the timetable, or a course above, to {canChange ? 'pick or change' : 'see'} its lecture, tutorial and lab.</p>
    </div>
  );
}
