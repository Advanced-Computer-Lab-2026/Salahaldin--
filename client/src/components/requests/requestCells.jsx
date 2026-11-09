import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime, formatRelative, formatTime } from '../../utils/formatDate.js';

// Shared table cells for the request lists (req 65).

export function studentCell(student) {
  if (!student) return <span className="mut">Student not found</span>;
  return (
    <>
      <b style={{ fontWeight: 400 }}>{student.fullName}</b>
      <span className="sub">{student.studentId || 'No student ID'}</span>
    </>
  );
}

export function advisorCell(advisor) {
  if (!advisor) return <span className="mut">Unknown advisor</span>;
  return (
    <>
      {advisor.fullName}
      <span className="sub review-email">{advisor.gucEmail}</span>
    </>
  );
}

export function courseCell(course) {
  if (!course) return <span className="mut">Course not found</span>;
  return (
    <>
      <b style={{ fontWeight: 400 }}>{course.courseCode}</b>
      <span className="sub">{course.courseName}</span>
    </>
  );
}

export function dateCell(value, empty = '—') {
  if (!value) return <span className="mut">{empty}</span>;
  const relative = formatRelative(value);
  // Never show the same date or time twice: "Today, 18:31" gets the date below, "24 Sep 2026" the time.
  const sub =
    relative === formatDate(value) ? formatTime(value) : relative.includes(formatTime(value)) ? formatDate(value) : formatDateTime(value);
  return (
    <>
      {relative}
      <span className="sub">{sub}</span>
    </>
  );
}

// The advisor's reason, cut to three lines in the table; the whole text is in the tooltip.
export function reasonCell(reason) {
  if (!reason) return <span className="mut">No reason given</span>;
  return (
    <span className="review-reason" title={reason}>
      {reason}
    </span>
  );
}

export function statusCell(status) {
  return <span className={statusChipClass(status)}>{status}</span>;
}
