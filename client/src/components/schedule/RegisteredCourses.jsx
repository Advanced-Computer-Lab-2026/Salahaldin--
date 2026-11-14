import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import { slotSummary, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import './RegisteredCourses.css';

// The registered courses part of the "My schedule" page (WeeklySchedulePage), for students and staff alike.
// req 32: the registered courses, the credit hours of each and the total registered credit hours.
// req 33: select a registered course to open its own page with its lecture, tutorial and lab (RegisteredCoursePage).
// Before opening it, the course is kept in this page's URL (?course=<id>), so Back (the page's or the browser's)
// returns here with that course highlighted and in view.
//
// <RegisteredCourses schedule={data} isAdvising={kind === 'advising'} coursePath={(courseId) => '...'} />
//   data: GET /api/{normal|advising}Schedules/:id
export default function RegisteredCourses({ schedule, isAdvising, coursePath }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const lastOpened = searchParams.get('course') || '';

  const courses = [...(schedule?.courses || [])].sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)));
  const total = schedule?.totalCreditHours ?? courses.reduce((sum, c) => sum + (c.course?.creditHours || 0), 0);
  const last = courses.find((c) => String(c.course?._id) === lastOpened) || null;

  const openCourse = (entry) => {
    const id = String(entry.course?._id);
    setSearchParams({ course: id }, { replace: true });
    navigate(coursePath(id));
  };

  // Back from a course page: focus its row, which also scrolls it into view.
  useEffect(() => {
    if (last) document.querySelector(`[aria-label="${rowLabel(last)}"]`)?.focus();
  }, [Boolean(last)]); // eslint-disable-line react-hooks/exhaustive-deps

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
        onRowClick={openCourse}
        getRowLabel={rowLabel}
        selectedKey={last ? lastOpened : undefined}
        emptyTitle="No courses"
        emptyMessage="This schedule has no courses this term."
      />
      {/* req 60: the bachelor project added by the advisor, with the season it is taken in */}
      {isAdvising && schedule?.bachelorProject?.included && (
        <div className="alert info" role="note">
          <i className="ic ic-grad lg" aria-hidden="true" />
          <span>
            <b>Bachelor project</b> · taken in {schedule.bachelorProject.season}. Courses taken with it count as extra hours.
          </span>
        </div>
      )}
      {courses.length > 0 && <p className="mut">Select a course to open its lecture, tutorial and lab.</p>}
    </Window>
  );
}

const rowLabel = (c) => `Open the lecture, tutorial and lab of ${c.course?.courseCode || 'this course'}`;
