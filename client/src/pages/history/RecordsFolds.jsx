import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Fold from '../../components/paper/Fold.jsx';
import GpaPlate from '../../components/paper/GpaPlate.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { MAJOR_NAMES } from '../../utils/academicHistory.js';
import './RecordsFolds.css';

const LIMIT = 2;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const sumHours = (courses) => courses.reduce((sum, course) => sum + (course.hours || 0), 0);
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

export default function RecordsFolds({ data, columns, emptyText, transcriptTo }) {
  const student = data.student;
  const sorted = (rows) =>
    [...rows].sort((a, b) => `${String(a.semester ?? 99).padStart(2, '0')} ${a.code}`.localeCompare(`${String(b.semester ?? 99).padStart(2, '0')} ${b.code}`));
  const current = useMemo(() => sorted(data.current), [data]);
  const completed = useMemo(() => [...data.completed].sort((a, b) => b.order - a.order || a.code.localeCompare(b.code)), [data]);
  const remaining = useMemo(() => sorted(data.remaining), [data]);

  const locked = data.remaining.filter((course) => course.prerequisites.some((item) => item.status === 'missing')).length;
  const failed = data.remaining.filter((course) => course.lastAttempt).length + data.current.filter((course) => course.note).length;
  const historySummary = [
    student.completedHours != null ? `${student.completedHours} h completed` : null,
    student.gpa != null ? `GPA ${student.gpa.toFixed(2)}` : null
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="col rf-folds">
      <Fold
        id="records.history"
        level="h2"
        title="Academic history"
        summary={historySummary || undefined}
        right={
          transcriptTo && (
            <Link className="btn sm" to={transcriptTo}>
              <i className="ic ic-file" aria-hidden="true" />
              View transcript →
            </Link>
          )
        }
      >
        <GpaPlate
          gpa={student.gpa}
          standing="GUC scale, lower is better"
          info={[
            <>
              <span title={MAJOR_NAMES[student.major] || undefined}>{student.major || 'No major yet'}</span>
              {' · '}
              {student.advisor?.fullName ? (
                <>
                  advisor <b>{student.advisor.fullName}</b>
                </>
              ) : (
                'no advisor yet'
              )}
            </>,
            <>
              {student.completedHours != null && (
                <>
                  <b>{student.completedHours} h</b> completed
                </>
              )}
              {student.completedHours != null && student.currentSemester != null && ' · '}
              {student.currentSemester != null && (
                <>
                  semester <b>{student.currentSemester}</b> now
                </>
              )}
            </>
          ]}
          semesters={semestersOf(student, data.completed)}
        />
      </Fold>

      <GroupFold
        id="records.current"
        title="Current courses"
        rows={current}
        summary={current.length ? `${plural(current.length, 'course', 'courses')} · ${sumHours(current)} h` : 'None'}
        columns={plain(columns.current)}
        empty={emptyText.current}
        more="more"
      />

      <div className="g2 rf-pair">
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
      </div>
    </div>
  );
}
