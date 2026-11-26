import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime, formatDay, formatRelative, formatTime } from '../../utils/formatDate.js';

export function studentCell(student) {
  if (!student) return <span className="mut">Student not found</span>;
  return (
    <>
      <b className="u-fw-400">{student.fullName}</b>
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
      <b className="u-fw-400">{course.courseCode}</b>
      <span className="sub">{course.courseName}</span>
    </>
  );
}

export function dateCell(value, empty = '—') {
  if (!value) return <span className="mut">{empty}</span>;
  const relative = formatRelative(value);
  const sub = relative === formatDate(value) ? formatTime(value) : relative.includes(formatTime(value)) ? formatDate(value) : formatDateTime(value);
  return (
    <>
      {relative}
      <span className="sub">{sub}</span>
    </>
  );
}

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

export function decisionText(item) {
  if (!item.respondedAt) return null;
  const who = item.respondedBy?.fullName || 'the Coordinator';
  return `${item.status} by ${who} on ${formatDate(item.respondedAt)}`;
}

export function dayCell(value) {
  if (!value) return <span className="mut">—</span>;
  return (
    <>
      {formatDay(value)}
      <span className="sub">{formatTime(value)}</span>
    </>
  );
}

export function twoLineCell(main, sub) {
  return (
    <>
      {main}
      {sub && <span className="sub review-email">{sub}</span>}
    </>
  );
}

export function cutLineCell(main, sub) {
  return (
    <>
      {main}
      {sub && (
        <span className="sub review-one" title={sub}>
          {sub}
        </span>
      )}
    </>
  );
}

export function nextCell(status, next, mine) {
  return (
    <span className="review-stc">
      {statusCell(status)}
      {next && (
        <span className="review-nx">
          {mine && <b className="yt">Your turn:</b>}
          {mine ? ` ${next}` : next}
        </span>
      )}
    </span>
  );
}
