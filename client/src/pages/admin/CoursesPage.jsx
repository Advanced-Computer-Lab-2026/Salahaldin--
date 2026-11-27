import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { COURSE_TYPES, MAJORS, SEASONS, SEMESTERS, TYPE_STYLE, readCatalogueView, saveCatalogueView } from '../../utils/courses.js';
import './CoursesPage.css';

const FILTER_KEYS = ['search', 'type', 'major', 'semester', 'season'];

const codeList = (courses = []) => courses.map((c) => c.courseCode).join(', ');

const COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    render: (c) => (
      <>
        <span className="nm">{c.courseCode}</span>
        <span className="sub">{c.courseName}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '80px', align: 'right', render: (c) => c.creditHours ?? '—' },
  { key: 'type', header: 'Type', width: '110px', render: (c) => TYPE_STYLE[c.courseType]?.label || c.courseType || '—' },
  {
    key: 'majors',
    header: 'Major · semester',
    width: 'minmax(0,1fr)',
    render: (c) => (
      <>
        {c.facultyMajor?.length ? c.facultyMajor.join(', ') : '—'}
        <span className="sub">{c.recommendedSemester != null ? `Semester ${c.recommendedSemester}` : 'No semester'}</span>
      </>
    )
  },
  { key: 'seasons', header: 'Offered', width: 'minmax(0,0.9fr)', render: (c) => (c.offeringSeason?.length ? c.offeringSeason.join(', ') : '—') },
  {
    key: 'prerequisites',
    header: 'Prerequisites',
    width: 'minmax(0,1.1fr)',
    render: (c) => (c.prerequisites?.length ? codeList(c.prerequisites) : 'None')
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

  const openCourse = (course) => {
    saveCatalogueView({ search: location.search, lastOpened: course._id });
    navigate(`/admin/courses/${course._id}`);
  };

  const courses = list.data;

  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase().replace(/\s+/g, '');
    return courses
      .filter((c) => !filters.type || c.courseType === filters.type)
      .filter((c) => !filters.major || (c.facultyMajor || []).includes(filters.major))
      .filter((c) => !filters.semester || String(c.recommendedSemester) === filters.semester)
      .filter((c) => !filters.season || (c.offeringSeason || []).includes(filters.season))
      .filter((c) => !query || `${c.courseCode}${c.courseName}`.toLowerCase().replace(/\s+/g, '').includes(query))
      .sort((a, b) => (a.recommendedSemester ?? 0) - (b.recommendedSemester ?? 0) || String(a.courseCode).localeCompare(String(b.courseCode)));
  }, [courses, searchParams]);
  // The shared list footer: Show 5/10/25/50 and the pages.
  const { pageRows, pager } = usePagedRows(shown, { id: 'courses', resetKey: JSON.stringify(filters) });

  const hasFilters = FILTER_KEYS.some((key) => String(filters[key] || '').trim() !== '');
  const isLoading = list.status === 'loading';
  const loadFailed = list.status === 'error';
  const closeToast = useCallback(() => setToast(''), []);

  return (
    <Shell path={['ADMINISTRATOR', 'COURSE_CATALOGUE']} help="Search or filter the catalogue, then open a course to see, edit or delete it.">
      <PageHead
        title="Course catalogue"
        actions={
          <>
            <Link className="btn" to="/admin/courses/import">
              Import CSV →
            </Link>
            <Link className="btn pri" to="/admin/courses/new">
              New course →
            </Link>
          </>
        }
      />

      {loadFailed && <ErrorAlert title="Could not load the catalogue" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <section className="win" aria-label="Course catalogue">
        <FilterBar
          compact
          id="courses"
          search={{
            label: 'Search by course code or name',
            placeholder: 'Course code (CSEN 501) or name',
            value: filters.search,
            onChange: (value) => setFilter('search', value)
          }}
          filters={[
            {
              key: 'type',
              label: 'Type',
              inline: true,
              value: filters.type,
              options: COURSE_TYPES.map((t) => ({ value: t, label: TYPE_STYLE[t].label })),
              onChange: (value) => setFilter('type', value)
            },
            {
              key: 'major',
              label: 'Major',
              inline: true,
              value: filters.major,
              options: MAJORS.map((m) => ({ value: m, label: m })),
              onChange: (value) => setFilter('major', value)
            },
            {
              key: 'semester',
              label: 'Semester',
              inline: true,
              value: filters.semester,
              options: SEMESTERS.map((n) => ({ value: String(n), label: `Semester ${n}` })),
              onChange: (value) => setFilter('semester', value)
            },
            {
              key: 'season',
              label: 'Offered',
              inline: true,
              value: filters.season,
              options: SEASONS.map((x) => ({ value: x, label: x })),
              onChange: (value) => setFilter('season', value)
            }
          ]}
          onClearAll={clearFilters}
        />
        {!loadFailed && <ResultCaption loading={isLoading} shown={shown.length} total={courses.length} always noun="courses" />}
        {loadFailed ? (
          <p className="mut win-b" role="status">
            The course catalogue is not available right now.
          </p>
        ) : (
          <>
            <DataTable
              label="Course catalogue"
              className="courses-table"
              columns={COLUMNS}
              rows={pageRows}
              getRowKey={(c) => c._id}
              onRowClick={openCourse}
              getRowLabel={(c) => `Open ${c.courseCode} details`}
              loading={isLoading}
              emptyTitle={hasFilters ? 'No matches' : 'No courses'}
              emptyMessage={
                hasFilters ? 'Try clearing a filter or checking the spelling of your search.' : 'The catalogue is empty. Add the first course with New course.'
              }
            />
            {pager.total > 0 && (
              <div className="lp-foot">
                <ListPager pager={pager} />
              </div>
            )}
          </>
        )}
      </section>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
