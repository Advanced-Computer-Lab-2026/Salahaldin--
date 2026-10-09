import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import { DAYS, SLOT_STYLE, SLOT_TYPES, slotSummary, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import './RegisteredCourses.css';

// "Group 1" for a lecture (its lecture group), "Tutorial 23" / "Lab 23" otherwise.
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);

const SESSION_COLUMNS = [
  {
    key: 'type',
    header: 'Type',
    width: '150px',
    render: (s) => <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`.trim()}>{s.type}</span>
  },
  { key: 'group', header: 'Group', width: 'minmax(0,1fr)', render: (s) => sessionGroup(s) },
  { key: 'day', header: 'Day', width: 'minmax(0,1fr)', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '150px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'room', header: 'Room', width: 'minmax(0,1fr)', render: (s) => s.room || '—' }
];

// The registered courses part of the "My schedule" page (WeeklySchedulePage), for students and staff alike.
// req 32: the registered courses, the credit hours of each and the total registered credit hours.
// req 33: select a registered course to see its assigned lecture, tutorial and lab (group, day, time, room).
// The chosen course is kept in the URL (?course=<id>), so a refresh or the browser's Back keeps it open.
//
// <RegisteredCourses schedule={data} isAdvising={kind === 'advising'} />   data: GET /api/{normal|advising}Schedules/:id
export default function RegisteredCourses({ schedule, isAdvising }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('course') || '';
  const detailsRef = useRef(null);

  const courses = [...(schedule?.courses || [])].sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)));
  const total = schedule?.totalCreditHours ?? courses.reduce((sum, c) => sum + (c.course?.creditHours || 0), 0);
  const selected = courses.find((c) => String(c.course?._id) === selectedId) || null;
  const sessions = [...(selected?.slots || [])].sort(
    (a, b) =>
      SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type) ||
      DAYS.indexOf(a.day) - DAYS.indexOf(b.day) ||
      String(a.startTime).localeCompare(String(b.startTime))
  );

  const selectCourse = (entry) => {
    const id = String(entry.course?._id);
    setSearchParams(id === selectedId ? {} : { course: id });
  };
  const closeDetails = () => setSearchParams({});

  // Opening a course moves focus (and the scroll) to its details.
  useEffect(() => {
    if (selected) detailsRef.current?.focus();
  }, [selectedId, Boolean(selected)]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = [
    { key: 'code', header: 'Code', width: '130px', render: (c) => c.course?.courseCode || '—' },
    { key: 'name', header: 'Course', width: 'minmax(0,2fr)', render: (c) => c.course?.courseName || '—' },
    ...(isAdvising
      ? [
          {
            key: 'kind',
            header: 'Type',
            width: '140px',
            render: (c) =>
              c.isMandatory === true ? (
                <span className="chip amber">Mandatory</span>
              ) : c.isMandatory === false ? (
                <span className="chip">Optional</span>
              ) : (
                '—'
              )
          }
        ]
      : []),
    { key: 'sessions', header: 'Sessions', width: 'minmax(0,1fr)', render: (c) => slotSummary(c.slots) },
    { key: 'hours', header: 'Credit hours', width: '150px', render: (c) => c.course?.creditHours ?? '—' }
  ];

  return (
    <>
      <Window
        title={`Registered courses · ${termLabel(schedule.academicTerm)}`}
        icon="book"
        bodyClassName="win-b col"
        footer={
          <span className="mc-total">
            <span>Total registered credit hours</span>
            <b>{hoursLabel(total)}</b>
          </span>
        }
      >
        <DataTable
          label="Registered courses"
          className="mc-table"
          columns={columns}
          rows={courses}
          getRowKey={(c) => String(c.course?._id)}
          onRowClick={selectCourse}
          getRowLabel={(c) => `Show the lecture, tutorial and lab of ${c.course?.courseCode || 'this course'}`}
          selectedKey={selected ? selectedId : undefined}
          emptyTitle="No courses"
          emptyMessage="This schedule has no courses this term."
        />
        {courses.length > 0 && !selected && <p className="mut">Select a course to see its lecture, tutorial and lab.</p>}
      </Window>

      {selected && (
        <Window title={`Course details · ${selected.course?.courseCode || 'Course'}`} icon="cal" bodyClassName="win-b col mc-details">
          <div className="row wrap mc-details-head">
            <h2 className="h2" tabIndex={-1} ref={detailsRef}>
              {selected.course?.courseCode} · {selected.course?.courseName}
            </h2>
            <button type="button" className="btn sm" onClick={closeDetails}>
              <i className="ic ic-x" aria-hidden="true" />
              Close details
            </button>
          </div>
          <dl className="dl">
            <dt>Credit hours</dt>
            <dd>{hoursLabel(selected.course?.creditHours)}</dd>
            {isAdvising && (
              <>
                <dt>Type</dt>
                <dd>{selected.isMandatory === true ? 'Mandatory' : selected.isMandatory === false ? 'Optional' : '—'}</dd>
              </>
            )}
            {SLOT_TYPES.filter((type) => sessions.some((s) => s.type === type)).map((type) => (
              <FragmentPair key={type} term={type} value={[...new Set(sessions.filter((s) => s.type === type).map(sessionGroup))].join(', ')} />
            ))}
          </dl>
          {sessions.length === 0 ? (
            <p className="mut">No lecture, tutorial or lab is assigned for this course yet.</p>
          ) : (
            <DataTable
              label={`Sessions of ${selected.course?.courseCode || 'this course'}`}
              className="mc-table"
              columns={SESSION_COLUMNS}
              rows={sessions}
              getRowKey={(s) => String(s.slotId)}
            />
          )}
        </Window>
      )}
    </>
  );
}

// One <dt>/<dd> pair, so a list of them can sit straight inside a <dl>.
function FragmentPair({ term, value }) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </>
  );
}
