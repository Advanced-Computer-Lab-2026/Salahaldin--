import { useMemo, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { Loading, LoadFailed, NotReady } from '../../components/instructor/States.jsx';
import { useLoad } from '../../components/instructor/useLoad.js';
import { loadCurrentTerm, useCurrentTerm } from '../../state/useCurrentTerm.js';
import { instructorApi } from '../../services/instructor.js';
import { termName } from '../../utils/academicTerms.js';
import { DAYS } from '../../utils/offerings.js';
import { classPath, dayIndex, groupText, openLabel, periodName, plural, range12, seatsText, toMinutes } from '../../utils/instructor.js';
import './Instructor.css';

const SORTERS = {
  course: (r) => `${r.courseCode} ${String(r.group ?? '').padStart(3, '0')}`,
  group: (r) => `${r.type} ${String(r.group ?? '').padStart(3, '0')}`,
  day: (r) => dayIndex(r.day) * 10000 + (toMinutes(r.startTime) ?? 0),
  room: (r) => String(r.room || '').toLowerCase(),
  seats: (r) => r.enrolled ?? 0
};

const COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1.5fr)',
    sortKey: 'course',
    render: (r) => (
      <>
        <span className="nm">{r.courseCode}</span>
        <span className="sub">{r.courseName}</span>
      </>
    )
  },
  { key: 'group', header: 'Group', width: 'minmax(0, 1fr)', sortKey: 'group', render: (r) => groupText(r) || '—' },
  {
    key: 'day',
    header: 'Day · period',
    width: 'minmax(0, 1.3fr)',
    sortKey: 'day',
    render: (r) =>
      (r.sessions?.length ? r.sessions : [r]).map((s) => (
        <span key={s.slotId || `${s.day}-${s.startTime}`} className="ins-when">
          {[s.day, periodName(s) || (s.startTime && range12(s.startTime, s.endTime))].filter(Boolean).join(' · ')}
        </span>
      ))
  },
  {
    key: 'room',
    header: 'Room',
    width: 'minmax(0, 0.8fr)',
    sortKey: 'room',
    phone: 'line',
    render: (r) => [...new Set((r.sessions?.length ? r.sessions : [r]).map((s) => s.room).filter(Boolean))].join(', ') || '—'
  },
  {
    key: 'seats',
    header: 'Students',
    width: 'minmax(0, 0.8fr)',
    align: 'center',
    sortKey: 'seats',
    phone: 'line',
    phonePrefix: 'students',
    render: (r) => <span className="ins-num">{seatsText(r)}</span>
  }
];

const TYPES = ['Lecture', 'Tutorial', 'Lab'];
const VIEW_LABELS = { Lecture: 'Lectures', Tutorial: 'Tutorials', Lab: 'Labs' };
const NOUNS = { Lecture: ['lecture group', 'lecture groups'], Tutorial: ['tutorial', 'tutorials'], Lab: ['lab', 'labs'] };

export default function InstructorClassesPage() {
  const term = useCurrentTerm();
  const list = useLoad((signal) => loadCurrentTerm().then((t) => instructorApi.classes(t?._id, { signal })), []);
  const [search, setSearch] = useState('');
  const [course, setCourse] = useState('');
  const [day, setDay] = useState('');
  const [view, setView] = useState('all');
  const [sort, setSort] = useState({ sortBy: 'day', sortDir: 'asc' });

  const all = useMemo(() => list.data || [], [list.data]);
  const counts = useMemo(() => Object.fromEntries(TYPES.map((t) => [t, all.filter((r) => r.type === t).length])), [all]);
  const views = [
    { value: 'all', label: 'All', count: all.length },
    ...TYPES.filter((t) => counts[t] > 0).map((t) => ({ value: t, label: VIEW_LABELS[t], count: counts[t] }))
  ];
  const rows = useMemo(() => (view === 'all' ? all : all.filter((r) => r.type === view)), [all, view]);
  const onDay = (r, d) => (r.sessions?.length ? r.sessions : [r]).some((s) => s.day === d);
  const courses = useMemo(() => [...new Set(rows.map((r) => r.courseCode))].sort(), [rows]);
  const days = useMemo(() => DAYS.filter((d) => rows.some((r) => onDay(r, d))), [rows]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pick = SORTERS[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return rows
      .filter((r) => (!q || `${r.courseCode} ${r.courseName}`.toLowerCase().includes(q)) && (!course || r.courseCode === course) && (!day || onDay(r, day)))
      .sort((a, b) => (pick(a) > pick(b) ? factor : pick(a) < pick(b) ? -factor : 0));
  }, [rows, search, course, day, sort]);

  const { pageRows, pager } = usePagedRows(shown, { id: 'instructorClasses', resetKey: JSON.stringify([search, course, day, view, sort]) });
  const clearAll = () => {
    setSearch('');
    setCourse('');
    setDay('');
  };
  const changeSort = (key) =>
    setSort((s) => (s.sortBy === key ? { sortBy: key, sortDir: s.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: 'asc' }));
  const termText = term ? termName(term) : 'this term';
  const ready = list.status === 'ready';

  return (
    <Shell path={['INSTRUCTOR', 'MY_CLASSES']} help="Every lecture, tutorial and lab group you teach this term. Open one to see its students.">
      <PageHead
        title="My classes"
        subtitle={
          ready && all.length > 0
            ? [...TYPES.filter((t) => counts[t] > 0).map((t) => plural(counts[t], NOUNS[t][0], NOUNS[t][1])), termText].join(' · ')
            : `Lectures, tutorials and labs you teach in ${termText}`
        }
      />

      <Window label="My classes" bodyClassName={null} className="s3 ins-win" footer={ready && shown.length > 0 ? <ListPager pager={pager} /> : null}>
        {list.status === 'loading' && (
          <div className="ins-state">
            <Loading what="your classes" />
          </div>
        )}
        {list.status === 'notready' && <NotReady what="Your classes" />}
        {list.status === 'error' && (
          <div className="ins-state">
            <LoadFailed what="your classes" error={list.error} onRetry={list.reload} />
          </div>
        )}
        {ready && all.length === 0 && <EmptyState title="No classes this term">No lecture, tutorial or lab is assigned to you in {termText}.</EmptyState>}
        {ready && all.length > 0 && (
          <>
            <DefsToolbar
              search={{ label: 'Search by course code or name', placeholder: 'Course code or name, e.g. CSEN 701', value: search, onChange: setSearch }}
              filters={[
                { key: 'course', label: 'Course', value: course, options: courses.map((c) => ({ value: c, label: c })), onChange: setCourse },
                { key: 'day', label: 'Day', value: day, options: days.map((d) => ({ value: d, label: d })), onChange: setDay }
              ]}
              views={views.length > 2 ? { label: 'Class type', value: view, options: views, onChange: setView } : undefined}
              onClearAll={clearAll}
            />
            <ResultCaption shown={shown.length} total={rows.length} noun={view === 'all' ? 'classes' : NOUNS[view][1]} />
            <SortTable
              label="My classes"
              columns={COLUMNS}
              rows={pageRows}
              getRowKey={(r) => `${r.offeringId}-${r.type}-${r.group}`}
              getRowHref={classPath}
              getRowLabel={openLabel}
              sort={sort}
              onSort={changeSort}
              emptyTitle="No matches"
              emptyMessage="No class matches these filters."
              emptyAction={
                <button type="button" className="btn" onClick={clearAll}>
                  Clear all
                </button>
              }
            />
          </>
        )}
      </Window>
    </Shell>
  );
}
