import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import IndexCard from '../../components/paper/IndexCard.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { Loading, LoadFailed, NotReady } from '../../components/instructor/States.jsx';
import { useLoad } from '../../components/instructor/useLoad.js';
import { instructorApi } from '../../services/instructor.js';
import { groupText, periodName, plural, range12 } from '../../utils/instructor.js';
import './Instructor.css';

const SORTERS = {
  name: (s) => String(s.name || '').toLowerCase(),
  gucId: (s) => String(s.gucId || ''),
  major: (s) => `${s.major || '~'} ${String(s.semester ?? 99).padStart(2, '0')}`,
  semester: (s) => Number(s.semester) || 0,
  studentType: (s) => s.studentType
};

const COLUMNS = [
  { key: 'name', header: 'Student', width: 'minmax(0, 1.3fr)', sortKey: 'name', render: (s) => <span className="nm">{s.name}</span> },
  { key: 'gucId', header: 'GUC ID', width: 'minmax(0, 0.9fr)', sortKey: 'gucId', render: (s) => s.gucId || '—' },
  { key: 'major', header: 'Major', width: 'minmax(0, 0.7fr)', sortKey: 'major', render: (s) => s.major || '—' },
  { key: 'studentType', header: 'Type', width: 'minmax(0, 0.8fr)', sortKey: 'studentType', phone: 'line', render: (s) => s.studentType || '—' },
  {
    key: 'semester',
    header: 'Semester',
    width: 'minmax(0, 0.8fr)',
    align: 'center',
    sortKey: 'semester',
    phone: 'line',
    phonePrefix: 'semester',
    render: (s) => s.semester ?? '—'
  },
  {
    key: 'email',
    header: 'Email',
    width: 'minmax(0, 1.7fr)',
    phone: 'line',
    render: (s) => (s.email ? <a href={`mailto:${s.email}`}>{s.email}</a> : '—')
  }
];

const options = (values) => values.map((v) => ({ value: String(v), label: String(v) }));

export default function ClassStudentsPage() {
  const { offeringId, type, groupNumber } = useParams();
  const fromSchedule = useLocation().state?.from === 'schedule';
  const view = useLoad((signal) => instructorApi.group(offeringId, type, groupNumber, { signal }), [offeringId, type, groupNumber]);
  const [search, setSearch] = useState('');
  const [major, setMajor] = useState('');
  const [semester, setSemester] = useState('');
  const [studentType, setStudentType] = useState('');
  const [sort, setSort] = useState({ sortBy: 'name', sortDir: 'asc' });

  const slot = view.data?.slot;
  const students = useMemo(() => view.data?.students || [], [view.data]);
  const majors = useMemo(() => [...new Set(students.map((s) => s.major).filter(Boolean))].sort(), [students]);
  const semesters = useMemo(() => [...new Set(students.map((s) => s.semester).filter((v) => v != null))].sort((a, b) => a - b), [students]);
  const types = useMemo(() => [...new Set(students.map((s) => s.studentType).filter(Boolean))].sort(), [students]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pick = SORTERS[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return students
      .filter(
        (s) =>
          (!q || `${s.name} ${s.gucId} ${s.email}`.toLowerCase().includes(q)) &&
          (!major || s.major === major) &&
          (!semester || String(s.semester) === semester) &&
          (!studentType || s.studentType === studentType)
      )
      .sort((a, b) => (pick(a) > pick(b) ? factor : pick(a) < pick(b) ? -factor : 0));
  }, [students, search, major, semester, studentType, sort]);
  const { pageRows, pager } = usePagedRows(shown, { id: 'classStudents', resetKey: JSON.stringify([search, major, semester, studentType, sort]) });
  const clearAll = () => {
    setSearch('');
    setMajor('');
    setSemester('');
    setStudentType('');
  };
  const changeSort = (key) =>
    setSort((s) => (s.sortBy === key ? { sortBy: key, sortDir: s.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: 'asc' }));

  const title = slot ? `${slot.courseCode} · ${groupText(slot)}` : 'Group';
  const missing = view.status === 'error' && (view.code === 404 || view.code === 400);
  const sessions = slot?.sessions?.length ? slot.sessions : slot ? [slot] : [];
  const when = (s) => [s.day, periodName(s), s.startTime && range12(s.startTime, s.endTime)].filter(Boolean).join(' · ');

  return (
    <Shell
      path={['INSTRUCTOR', fromSchedule ? 'MY_SCHEDULE' : 'MY_CLASSES', title]}
      help="The students registered in this group. Search by name, GUC ID or email."
    >
      <PageHead title={title} subtitle={slot?.courseName || 'Students in one of your groups'} />

      {view.status === 'loading' && <Loading what="the group" />}
      {view.status === 'notready' && (
        <Window label="Group students" bodyClassName="win-b">
          <NotReady what="This group's students" />
          <Link className="btn" to="/instructor/classes">
            My classes
          </Link>
        </Window>
      )}
      {view.status === 'error' &&
        (missing ? (
          <EmptyState
            mood="worried"
            title="Group not found"
            action={
              <Link className="btn" to="/instructor/classes">
                My classes
              </Link>
            }
          >
            This group doesn&apos;t exist or isn&apos;t one you teach.
          </EmptyState>
        ) : (
          <LoadFailed what="the group" error={view.error} onRetry={view.reload} />
        ))}

      {view.status === 'ready' && (
        <>
          {slot && (
            <div className="ins-head">
              <IndexCard
                title={sessions.length > 1 ? 'Sessions' : 'When and where'}
                label={`${title} details`}
                tail={false}
                rows={[
                  ...(sessions.length > 1
                    ? sessions.map((s, i) => [`Session ${i + 1}`, [when(s), s.room].filter(Boolean).join(' · ') || '—'])
                    : [
                        ['Day', slot.day || '—'],
                        ['Period', [periodName(slot), slot.startTime && range12(slot.startTime, slot.endTime)].filter(Boolean).join(' · ') || '—'],
                        ['Room', slot.room || '—']
                      ]),
                  ['Capacity', slot.maxCapacity ? `${slot.maxCapacity} seats` : '—']
                ]}
              />
            </div>
          )}

          <Window title="Students" icon="user" bodyClassName={null} className="s3 ins-win" footer={shown.length > 0 ? <ListPager pager={pager} /> : null}>
            {students.length === 0 ? (
              <EmptyState title="No students yet">No student is registered in this group yet.</EmptyState>
            ) : (
              <>
                <DefsToolbar
                  search={{ label: 'Search by name, GUC ID or email', placeholder: 'Name, GUC ID or email', value: search, onChange: setSearch }}
                  filters={[
                    { key: 'major', label: 'Major', value: major, options: options(majors), onChange: setMajor },
                    { key: 'semester', label: 'Semester', value: semester, options: options(semesters), onChange: setSemester },
                    { key: 'studentType', label: 'Student type', value: studentType, options: options(types), onChange: setStudentType }
                  ]}
                  onClearAll={clearAll}
                />
                <ResultCaption shown={shown.length} total={students.length} noun={students.length === 1 ? 'student' : 'students'} />
                <SortTable
                  label={`Students in ${title}`}
                  columns={COLUMNS}
                  rows={pageRows}
                  getRowKey={(s) => s.id}
                  sort={sort}
                  onSort={changeSort}
                  emptyTitle="No matches"
                  emptyMessage={`No student matches these filters. ${plural(students.length, 'student is', 'students are')} in this group.`}
                  emptyAction={
                    <button type="button" className="btn" onClick={clearAll}>
                      Clear all
                    </button>
                  }
                />
              </>
            )}
          </Window>
        </>
      )}
    </Shell>
  );
}
