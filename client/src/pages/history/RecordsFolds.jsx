import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Fold from '../../components/paper/Fold.jsx';
import GpaPlate from '../../components/paper/GpaPlate.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import { MAJOR_NAMES } from '../../utils/academicHistory.js';
import './RecordsFolds.css';

const LIMIT = 5;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const sumHours = (courses) => courses.reduce((sum, course) => sum + (course.hours || 0), 0);

function semestersOf(student, completed) {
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

function sortRows(rows, sort, sorters) {
  const pick = sorters[sort.sortBy] || sorters.plan;
  const factor = sort.sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const first = pick(a);
    const second = pick(b);
    if (first > second) return factor;
    if (first < second) return -factor;
    return a.code.localeCompare(b.code);
  });
}

function GroupFold({ id, title, rows, total, summary, columns, sort, onSort, empty, filtered, children }) {
  const [all, setAll] = useState(false);
  const visible = all ? rows : rows.slice(0, LIMIT);
  return (
    <Fold id={id} level="h2" title={total > 0 ? `${title} · ${total}` : title} summary={summary}>
      <div className="col rf-body">
        {children}
        <DataTable
          label={title}
          className={`history-table rf-table rf-${id.split('.').pop()}`}
          columns={columns}
          rows={visible}
          getRowKey={(course) => course.key}
          sort={sort}
          onSort={onSort}
          emptyTitle={filtered ? 'No matches' : empty[0]}
          emptyMessage={filtered ? 'Try another course code or name, or clear the search.' : empty[1]}
        />
        {rows.length > LIMIT && (
          <button type="button" className="disc" aria-expanded={all} onClick={() => setAll((open) => !open)}>
            <span className="bx" aria-hidden="true">
              {all ? '−' : '+'}
            </span>
            {all ? 'Show fewer' : `Show all ${rows.length}`}
          </button>
        )}
      </div>
    </Fold>
  );
}

export default function RecordsFolds({ data, columns, sorters, defaultSort, emptyText, legend, transcriptTo }) {
  const [search, setSearch] = useState('');
  const [season, setSeason] = useState('');
  const [sorts, setSorts] = useState(defaultSort);
  const student = data.student;
  const query = search.trim().toLowerCase();

  const groups = useMemo(() => {
    const match = (course) => !query || `${course.code} ${course.name}`.toLowerCase().includes(query);
    return {
      current: sortRows(data.current.filter(match), sorts.current, sorters),
      completed: sortRows(data.completed.filter(match), sorts.completed, sorters),
      remaining: sortRows(
        data.remaining.filter(match).filter((course) => !season || course.seasons.includes(season)),
        sorts.remaining,
        sorters
      )
    };
  }, [data, query, season, sorts, sorters]);

  const sortFor = (key) => (by) =>
    setSorts((current) => {
      const now = current[key];
      const next = now.sortBy === by ? { sortBy: by, sortDir: now.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: by, sortDir: by === 'taken' ? 'desc' : 'asc' };
      return { ...current, [key]: next };
    });

  const locked = data.remaining.filter((course) => course.prerequisites.some((item) => item.status === 'missing')).length;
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
          summary={[
            student.major ? `${student.major}${MAJOR_NAMES[student.major] ? ` (${MAJOR_NAMES[student.major]})` : ''}` : 'No major yet',
            student.advisor?.fullName ? `advisor ${student.advisor.fullName}` : 'no advisor yet',
            student.completedHours != null ? `${student.completedHours} h completed` : null,
            student.currentSemester != null ? `semester ${student.currentSemester} now${data.currentTerm ? ` (${data.currentTerm})` : ''}` : null
          ]
            .filter(Boolean)
            .join(' · ')}
          semesters={semestersOf(student, data.completed)}
        />
      </Fold>

      <div className="rf-search" role="search" aria-label="Search the courses">
        <Field
          id="history-search"
          label="Search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Course code (CSEN 501) or name"
          autoComplete="off"
        />
      </div>

      <GroupFold
        id="records.current"
        title="Current courses"
        rows={groups.current}
        total={data.current.length}
        summary={data.current.length ? `${plural(data.current.length, 'course', 'courses')} · ${sumHours(data.current)} h` : 'None'}
        columns={columns.current}
        sort={sorts.current}
        onSort={sortFor('current')}
        empty={emptyText.current}
        filtered={Boolean(query)}
      />

      <div className="g2 rf-pair">
        <GroupFold
          id="records.completed"
          title="Completed courses"
          rows={groups.completed}
          total={data.completed.length}
          summary={data.completed.length ? `${plural(data.completed.length, 'course', 'courses')} · ${sumHours(data.completed)} h` : 'None'}
          columns={columns.completed}
          sort={sorts.completed}
          onSort={sortFor('completed')}
          empty={emptyText.completed}
          filtered={Boolean(query)}
        />

        <GroupFold
          id="records.remaining"
          title="Remaining courses"
          rows={groups.remaining}
          total={data.remaining.length}
          summary={
            data.remaining.length
              ? [plural(data.remaining.length, 'course', 'courses'), locked > 0 ? `${locked} not unlocked yet` : null].filter(Boolean).join(' · ')
              : 'None'
          }
          columns={columns.remaining}
          sort={sorts.remaining}
          onSort={sortFor('remaining')}
          empty={emptyText.remaining}
          filtered={Boolean(query) || Boolean(season)}
        >
          <div className="rf-season">
            <Field id="history-season" label="Offering season" as="select" value={season} onChange={(event) => setSeason(event.target.value)}>
              <option value="">All seasons</option>
              <option value="Winter">Winter</option>
              <option value="Spring">Spring</option>
              <option value="Summer">Summer</option>
            </Field>
          </div>
          {legend}
        </GroupFold>
      </div>
    </div>
  );
}
