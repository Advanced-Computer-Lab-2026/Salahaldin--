import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Fold from '../../components/paper/Fold.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import './RecordsFolds.css';

const LIMIT = 2;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const plain = (columns) => columns.map(({ sortKey, ...column }) => column);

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

function GroupFold({ id, title, rows, summary, columns, empty, more, defaultOpen }) {
  const [all, setAll] = useState(false);
  const visible = all ? rows : rows.slice(0, LIMIT);
  return (
    <Fold id={id} level="h2" title={rows.length > 0 ? `${title} · ${rows.length}` : title} summary={summary} defaultOpen={defaultOpen}>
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
        {rows.length > LIMIT && (
          <div>
            <button type="button" className="disc" aria-expanded={all} onClick={() => setAll((open) => !open)}>
              <span className="bx" aria-hidden="true">
                {all ? '−' : '+'}
              </span>
              {all ? 'Show fewer' : more === 'more' ? `Show ${rows.length - LIMIT} more` : `Show all ${rows.length}`}
            </button>
          </div>
        )}
      </div>
    </Fold>
  );
}

// Current courses are on the Schedule tab and completed courses with their grades on the transcript, so the Records
// tab links to both instead of repeating them.
export default function RecordsFolds({ data, columns, emptyText, transcriptTo, scheduleTo }) {
  const student = data.student;
  const sorted = (rows) =>
    [...rows].sort((a, b) => `${String(a.semester ?? 99).padStart(2, '0')} ${a.code}`.localeCompare(`${String(b.semester ?? 99).padStart(2, '0')} ${b.code}`));
  const remaining = useMemo(() => sorted(data.remaining), [data]);

  const locked = data.remaining.filter((course) => course.prerequisites.some((item) => item.status === 'missing')).length;
  return (
    <div className="col rf-folds">
      <Fold
        id="records.history"
        level="h2"
        title="Academic history"
        right={
          (transcriptTo || scheduleTo) && (
            <span className="row rf-links">
              {scheduleTo && (
                <Link className="btn sm" to={scheduleTo}>
                  <i className="ic ic-cal" aria-hidden="true" />
                  Current courses →
                </Link>
              )}
              {transcriptTo && (
                <Link className="btn sm" to={transcriptTo}>
                  <i className="ic ic-file" aria-hidden="true" />
                  View transcript →
                </Link>
              )}
            </span>
          )
        }
      >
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
      </Fold>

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
    </div>
  );
}
