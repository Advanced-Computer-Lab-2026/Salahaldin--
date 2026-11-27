<<<<<<< HEAD
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Fold from '../../components/paper/Fold.jsx';
import GpaPlate from '../../components/paper/GpaPlate.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Pager, { FOLD_PAGE_SIZE, rangeText, usePaged } from '../../components/ui/Pager.jsx';
import { MAJOR_NAMES } from '../../utils/academicHistory.js';
import './RecordsFolds.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const sumHours = (courses) => courses.reduce((sum, course) => sum + (course.hours || 0), 0);
const plain = (columns) => columns.map(({ sortKey, ...column }) => column);

=======
import { Link } from 'react-router-dom';
import Fold from '../../components/paper/Fold.jsx';
import './RecordsFolds.css';

>>>>>>> origin/main
export function semestersOf(student, completed) {
  const now = student?.currentSemester;
  if (!Number.isFinite(now)) return [];
  const last = Math.max(10, now + 1);
  const byPlan = new Map();
  completed.forEach((course) => {
    if (Number.isFinite(course.semester)) byPlan.set(course.semester, (byPlan.get(course.semester) || 0) + (course.hours || 0));
  });
  return Array.from({ length: last }, (_, index) => {
    const number = index + 1;
    const state = number < now ? 'done' : number === now ? 'now' : 'next';
    return { number, state, hours: byPlan.get(number) ?? null };
  });
}

<<<<<<< HEAD
function GroupFold({ id, title, rows, summary, columns, empty, defaultOpen }) {
  const paged = usePaged(rows, FOLD_PAGE_SIZE, rows.length);
  const visible = paged.rows;
  return (
    <Fold id={id} level="h2" title={title} summary={summary} defaultOpen={defaultOpen}>
      <div className="col rf-body">
        <DataTable
          label={title}
          className={`history-table rf-table rf-${id.split('.').pop()}`}
          columns={columns}
          rows={visible}
          getRowKey={(course) => course.key}
          emptyTitle={empty[0]}
          emptyMessage={empty[1]}
        />
        {paged.pages > 1 && (
          <div className="pager-foot">
            <Pager paged={paged} label={`${title} pages`} range={rangeText(paged, 'courses')} />
          </div>
        )}
      </div>
    </Fold>
  );
}

export default function RecordsFolds({ data, columns, emptyText, transcriptTo }) {
=======
// Current courses are on the Schedule tab, completed courses with their grades on the transcript and the remaining
// courses on their own page, so the Records tab links to all three instead of repeating them.
export default function RecordsFolds({ data, transcriptTo, scheduleTo, remainingTo }) {
>>>>>>> origin/main
  const student = data.student;
  const remainingHours = data.remaining.reduce((sum, course) => sum + (course.hours || 0), 0);
  // The three places the rest of the history lives, as tiles beside the card (they fill the row instead of the header).
  const tiles = [
    remainingTo && {
      to: remainingTo,
      icon: 'list',
      label: 'Remaining courses',
      hint: `${data.remaining.length} ${data.remaining.length === 1 ? 'course' : 'courses'} · ${remainingHours} h left`
    },
    scheduleTo && { to: scheduleTo, icon: 'cal', label: 'Current courses', hint: 'This term, on the Schedule tab' },
    transcriptTo && { to: transcriptTo, icon: 'file', label: 'View transcript', hint: 'Completed courses and grades, by year' }
  ].filter(Boolean);
  return (
    <div className="col rf-folds">
      <Fold
        id="records.history"
        level="h2"
        title="Academic history"
      >
        <div className="rf-row">
        {/* Req: the academic history shows the student's advisor, major, GPA, completed hours and current semester. */}
        <dl className="row wrap rf-stats">
          <div>
            <dt>GPA</dt>
            <dd>
              <b>{Number.isFinite(student.gpa) ? student.gpa.toFixed(2) : '—'}</b>
            </dd>
          </div>
          <div>
            <dt>Completed</dt>
            <dd>
              <b>{student.completedHours ?? '—'}</b> h
            </dd>
          </div>
          <div>
            <dt>Semester</dt>
            <dd>
              <b>{student.currentSemester ?? '—'}</b>
            </dd>
          </div>
          <div>
            <dt>Major</dt>
            <dd>{student.major || 'No major yet'}</dd>
          </div>
          <div>
            <dt>Advisor</dt>
            <dd>{student.advisor?.fullName || 'No advisor yet'}</dd>
          </div>
        </dl>
        {tiles.length > 0 && (
          <nav className="rf-tiles" aria-label="More of the academic history">
            {tiles.map((tile) => (
              <Link key={tile.to} className="rf-tile" to={tile.to}>
                <i className={`ic ic-${tile.icon}`} aria-hidden="true" />
                <span className="rf-tl">
                  <b>{tile.label} →</b>
                  <span className="mut">{tile.hint}</span>
                </span>
              </Link>
            ))}
          </nav>
        )}
        </div>
      </Fold>
<<<<<<< HEAD

      <GroupFold
        id="records.current"
        title="Current courses"
        rows={current}
        summary={current.length ? `${plural(current.length, 'course', 'courses')} · ${sumHours(current)} h` : 'None'}
        columns={plain(columns.current)}
        empty={emptyText.current}
      />

      <GroupFold
        id="records.completed"
        title="Completed courses"
        rows={completed}
        summary={
          completed.length ? [plural(completed.length, 'course', 'courses'), failed > 0 ? `${failed} failed` : null].filter(Boolean).join(' · ') : 'None'
        }
        columns={plain(columns.completed)}
        empty={emptyText.completed}
        defaultOpen={false}
      />

      <GroupFold
        id="records.remaining"
        title="Remaining courses"
        rows={remaining}
        summary={
          remaining.length
            ? [plural(remaining.length, 'course', 'courses'), locked > 0 ? `${locked} not unlocked yet` : null].filter(Boolean).join(' · ')
            : 'None'
        }
        columns={plain(columns.remaining)}
        empty={emptyText.remaining}
      />
=======
>>>>>>> origin/main
    </div>
  );
}
