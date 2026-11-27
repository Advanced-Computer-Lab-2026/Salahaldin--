import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import { slotSummary, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import './RegisteredCourses.css';

// studentView: the student's own My schedule. Mandatory shows as a chip by the name, the total sits in the section title.
export default function RegisteredCourses({ schedule, isAdvising, coursePath, bare = false, studentView = false }) {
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

  useEffect(() => {
    if (last) document.querySelector(`[aria-label="${rowLabel(last)}"]`)?.focus();
  }, [Boolean(last)]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = [
    { key: 'code', header: 'Code', width: '130px', render: (c) => c.course?.courseCode || '—' },
    {
      key: 'name',
      header: 'Course',
      width: 'minmax(0,2fr)',
      render: (c) =>
        studentView && c.isMandatory === true ? (
          <span className="mc-name">
            {c.course?.courseName || '—'} <span className="chip amber">Mandatory</span>
          </span>
        ) : (
          c.course?.courseName || '—'
        )
    },
    ...(isAdvising && !studentView
      ? [
          {
            key: 'kind',
            header: 'Type',
            width: '140px',
            render: (c) =>
              c.isMandatory === true ? <span className="chip amber">Mandatory</span> : c.isMandatory === false ? <span className="chip">Optional</span> : '—'
          }
        ]
      : []),
    { key: 'sessions', header: 'Sessions', width: 'minmax(0,1fr)', render: (c) => slotSummary(c.slots) },
    { key: 'hours', header: studentView ? 'Hours' : 'Credit hours', width: '150px', render: (c) => c.course?.creditHours ?? '—' }
  ];

  const table = (
    <DataTable
      label="Registered courses"
      className="mc-table"
      columns={columns}
      rows={courses}
      getRowKey={(c) => String(c.course?._id)}
      onRowClick={openCourse}
      getRowLabel={rowLabel}
      selectedKey={last ? lastOpened : undefined}
      emptyFloppy
      emptyTitle="No courses"
      emptyMessage="This schedule has no courses this term."
    />
  );
  const project = isAdvising && schedule?.bachelorProject?.included && (
    <div className="alert info" role="note">
      <i className="ic ic-grad lg" aria-hidden="true" />
      <span>
        <b>Bachelor project</b> · taken in {schedule.bachelorProject.season}. Courses taken with it count as extra hours.
      </span>
    </div>
  );

  if (bare)
    return (
      <>
        {table}
        {project}
        {!studentView && <div className="mc-tot">Total: {hoursLabel(total)}</div>}
      </>
    );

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
        emptyFloppy
        emptyTitle="No courses"
        emptyMessage="This schedule has no courses this term."
      />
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
