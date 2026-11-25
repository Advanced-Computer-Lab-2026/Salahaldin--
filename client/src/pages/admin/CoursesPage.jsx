import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { COURSE_TYPES, MAJORS, SEASONS, SEMESTERS, TYPE_STYLE, readCatalogueView, saveCatalogueView } from '../../utils/courses.js';
import './CoursesPage.css';

const FILTER_KEYS = ['search', 'type', 'major', 'semester', 'season'];
const DEFAULT_SORT = 'recommendedSemester';

const SORTERS = {
  courseCode: (c) => c.courseCode || '',
  creditHours: (c) => c.creditHours ?? 0,
  recommendedSemester: (c) => c.recommendedSemester ?? 0
};

const codeList = (courses = []) => courses.map((c) => c.courseCode).join(', ');

function TypeChip({ type }) {
  return <span className={`chip plain ${TYPE_STYLE[type]?.chip || ''}`.trim()}>{type || 'No type'}</span>;
}

const COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    sortKey: 'courseCode',
    render: (c) => (
      <>
        {c.courseCode}
        <span className="sub">{c.courseName}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hrs', width: '88px', sortKey: 'creditHours', render: (c) => c.creditHours ?? '—' },
  { key: 'type', header: 'Type', width: '136px', render: (c) => <TypeChip type={c.courseType} /> },
  { key: 'majors', header: 'Majors', width: '120px', render: (c) => (c.facultyMajor?.length ? c.facultyMajor.join(' · ') : '—') },
  { key: 'semester', header: 'Semester', width: '136px', sortKey: 'recommendedSemester', render: (c) => c.recommendedSemester ?? '—' },
  { key: 'seasons', header: 'Offered in', width: 'minmax(0,1fr)', render: (c) => (c.offeringSeason?.length ? c.offeringSeason.join(' · ') : '—') },
  {
    key: 'prerequisites',
    header: 'Prerequisites',
    width: 'minmax(0,1.1fr)',
    render: (c) => (c.prerequisites?.length ? codeList(c.prerequisites) : <span className="mut">None</span>)
  }
];

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{title}</b>
        <span>{message}</span>
        {onRetry && (
          <div>
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CoursesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');

  const filters = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || '']));
  const sortBy = SORTERS[searchParams.get('sort')] ? searchParams.get('sort') : DEFAULT_SORT;
  const sort = { sortBy, sortDir: searchParams.get('dir') === 'desc' ? 'desc' : 'asc' };

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state, location.search, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    coursesApi
      .list({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (list.status !== 'ready') return;
    const { lastOpened } = readCatalogueView();
    if (!lastOpened) return;
    saveCatalogueView({ search: location.search });
    const course = list.data.find((c) => c._id === lastOpened);
    if (course) document.querySelector(`[aria-label="Open ${course.courseCode} details"]`)?.focus();
  }, [list.status]);

  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setSearchParams(next, { replace: true });
  };
  const setFilter = (name, value) => updateParams({ [name]: value });
  const clearFilters = () => updateParams(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));
  const changeSort = (key) => {
    const dir = sort.sortBy === key && sort.sortDir === 'asc' ? 'desc' : 'asc';
    updateParams({ sort: key === DEFAULT_SORT ? '' : key, dir: dir === 'asc' ? '' : dir });
  };

  const openCourse = (course) => {
    saveCatalogueView({ search: location.search, lastOpened: course._id });
    navigate(`/admin/courses/${course._id}`);
  };

  const courses = list.data;

  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase().replace(/\s+/g, '');
    const pick = SORTERS[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return courses
      .filter((c) => !filters.type || c.courseType === filters.type)
      .filter((c) => !filters.major || (c.facultyMajor || []).includes(filters.major))
      .filter((c) => !filters.semester || String(c.recommendedSemester) === filters.semester)
      .filter((c) => !filters.season || (c.offeringSeason || []).includes(filters.season))
      .filter((c) => !query || `${c.courseCode}${c.courseName}`.toLowerCase().replace(/\s+/g, '').includes(query))
      .sort((a, b) => {
        const first = pick(a);
        const second = pick(b);
        if (first > second) return factor;
        if (first < second) return -factor;
        return String(a.courseCode).localeCompare(String(b.courseCode));
      });
  }, [courses, searchParams]);

  const hasFilters = FILTER_KEYS.some((key) => String(filters[key] || '').trim() !== '');
  const isLoading = list.status === 'loading';
  const loadFailed = list.status === 'error';
  const typeCounts = COURSE_TYPES.map((type) => [courses.filter((c) => c.courseType === type).length, type.toLowerCase()])
    .filter(([n]) => n > 0)
    .map(([n, type]) => `${n} ${type}`)
    .join(' · ');

  const closeToast = useCallback(() => setToast(''), []);

  return (
    <Shell
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE']}
      help="Search or filter the catalogue, then open a course to see, edit or delete it."
    >
      <PageHead
        title="Course catalogue"
        subtitle="Every course in the curriculum, with its credit hours, majors, seasons and prerequisites."
        actions={
          <>
            <Link className="btn" to="/admin/courses/import">
              <i className="ic ic-file" aria-hidden="true" />
              Import CSV
            </Link>
            <Link className="btn pri" to="/admin/courses/new">
              <i className="ic ic-plus" aria-hidden="true" />
              New course
            </Link>
          </>
        }
      />

      {loadFailed && <ErrorAlert title="Could not load the catalogue" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <Window label="Course catalogue" bodyClassName={null}>
        <FilterBar
          id="courses"
          search={{ label: 'Search by course code or name', placeholder: 'Search by course code (CSEN 501) or name', value: filters.search, onChange: (value) => setFilter('search', value) }}
          filters={[
            { key: 'type', label: 'Type', inline: true, value: filters.type, options: COURSE_TYPES.map((t) => ({ value: t, label: TYPE_STYLE[t].label })), onChange: (value) => setFilter('type', value) },
            { key: 'major', label: 'Major', inline: true, value: filters.major, options: MAJORS.map((m) => ({ value: m, label: m })), onChange: (value) => setFilter('major', value) },
            {
              key: 'semester',
              label: 'Semester',
              value: filters.semester,
              options: SEMESTERS.map((n) => ({ value: String(n), label: `Semester ${n}` })),
              onChange: (value) => setFilter('semester', value)
            },
            { key: 'season', label: 'Offered in', value: filters.season, options: SEASONS.map((x) => ({ value: x, label: x })), onChange: (value) => setFilter('season', value) }
          ]}
          onClearAll={clearFilters}
        />
        {!loadFailed && <ResultCaption loading={isLoading} shown={shown.length} total={courses.length} noun={courses.length === 1 ? 'course' : 'courses'} extra={courses.length ? typeCounts : null} />}
        {loadFailed ? (
          <p className="mut win-b" role="status">
            The course catalogue is not available right now.
          </p>
        ) : (
          <DataTable
            label="Course catalogue"
            className="courses-table"
            columns={COLUMNS}
            rows={shown}
            getRowKey={(c) => c._id}
            onRowClick={openCourse}
            getRowLabel={(c) => `Open ${c.courseCode} details`}
            sort={sort}
            onSort={changeSort}
            loading={isLoading}
            emptyTitle={hasFilters ? 'No matches' : 'No courses'}
            emptyMessage={
              hasFilters ? 'Try clearing a filter or checking the spelling of your search.' : 'The catalogue is empty. Add the first course with New course.'
            }
          />
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
