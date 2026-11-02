import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import { courseCell } from './requestCells.jsx';

// A graduation plan's courses, one table per term in calendar order (req 110, 113, 114).

const COLUMNS = [
  { key: 'course', header: 'Course', width: 'minmax(0, 1fr)', render: courseCell },
  { key: 'hours', header: 'Credit hours', width: '140px', render: (c) => c.creditHours ?? '—' },
  {
    key: 'seasons',
    header: 'Offered in',
    width: '200px',
    render: (c) =>
      c.offeringSeason.length ? (
        <span className="row wrap" style={{ gap: 6 }}>
          {c.offeringSeason.map((season) => (
            <span key={season} className="tag">
              {season}
            </span>
          ))}
        </span>
      ) : (
        <span className="mut">Not set</span>
      )
  }
];

export default function PlanTerms({ plan }) {
  return (
    <Window title="PLAN_BY_TERM.DB" icon="cal" bodyClassName="win-b col" footer={
      <>
        <span>
          {plan.courseCount} {plan.courseCount === 1 ? 'course' : 'courses'} · {plan.totalHours} credit hours
        </span>
        <span className="sp" />
        <span className="mut">{plan.byTerm.length} {plan.byTerm.length === 1 ? 'term' : 'terms'}</span>
      </>
    }>
      {plan.byTerm.length === 0 && plan.unplacedCourses.length === 0 && !plan.exitExamCourse && (
        <div className="empty">
          <b className="px">No courses</b>
          <br />
          This plan has no courses yet.
        </div>
      )}
      {plan.byTerm.map((group) => (
        <section key={group.academicTerm.id} className="col" style={{ gap: 8 }} aria-label={group.academicTerm.label}>
          <div className="row wrap" style={{ gap: 10 }}>
            <b className="px" style={{ fontSize: 12 }}>
              {group.academicTerm.label.toUpperCase()}
            </b>
            <span className="chip plain">{group.totalHours} hrs</span>
          </div>
          <DataTable
            label={`Courses in ${group.academicTerm.label}`}
            columns={COLUMNS}
            rows={group.courses}
            getRowKey={(c) => c.id}
            emptyTitle="No courses"
            emptyMessage="No course is placed in this term."
          />
        </section>
      ))}
      {plan.unplacedCourses.length > 0 && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>Not placed in any term: {plan.unplacedCourses.map((c) => c.courseCode).join(', ')}.</span>
        </div>
      )}
      {plan.exitExamCourse && (
        <div className="alert info" role="status">
          <i className="ic ic-grad lg" aria-hidden="true" />
          <span>
            {plan.exitExamCourse.courseCode} · {plan.exitExamCourse.courseName} is covered by an exit exam instead of a term.
          </span>
        </div>
      )}
    </Window>
  );
}
