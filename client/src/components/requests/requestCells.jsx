import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime, formatRelative, formatTime } from '../../utils/formatDate.js';

// Shared table cells for the request and plan lists (req 65-68, 108-115).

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
  return (
    <>
      {relative}
      <span className="sub">{relative === formatDate(value) ? formatTime(value) : formatDateTime(value)}</span>
    </>
  );
}

export function statusCell(status) {
  return <span className={statusChipClass(status)}>{status}</span>;
}

export function decisionText(item) {
  if (!item.respondedAt) return null;
  const who = item.respondedBy?.fullName || 'the Coordinator';
  return `${item.status === 'Draft' ? 'Returned' : item.status} by ${who} on ${formatDate(item.respondedAt)}`;
}
