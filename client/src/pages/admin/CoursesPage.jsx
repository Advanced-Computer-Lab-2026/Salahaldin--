import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { COURSE_TYPES, MAJORS, SEASONS, SEMESTERS, TYPE_STYLE, hoursLabel, requiredBy } from '../../utils/courses.js';
import './CoursesPage.css';

const EMPTY_FILTERS = { search: '', type: '', major: '', semester: '', season: '' };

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
      <div className="col" style={{ gap: 8 }}>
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

// Admin "Course catalogue" page. req 19: list the catalogue and open a course to see its details.
// req 21: delete a course that nothing uses. Creating (req 18) and editing (req 20) happen in CourseFormPage.
export default function CoursesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedId = searchParams.get('course') || '';

  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [detail, setDetail] = useState({ status: 'idle', data: null, error: '' });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = useState({ sortBy: 'recommendedSemester', sortDir: 'asc' });
  const [reloadKey, setReloadKey] = useState(0);
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [toast, setToast] = useState('');
  const detailRef = useRef(null);

  // Set by the course form (req 18, 20) after a successful save.
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state, location.search, navigate]);

  // The whole catalogue. It is small enough to search, filter and sort in the browser.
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

  // The opened course.
  useEffect(() => {
    if (!selectedId) {
      setDetail({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '' });
    coursesApi
      .detail(selectedId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetail({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [selectedId, reloadKey]);

  // The details sit under a long list, so bring the whole window into view, not just its title bar.
  useEffect(() => {
    if (!selectedId || !detailRef.current) return;
    detailRef.current.focus({ preventScroll: true });
    detailRef.current.scrollIntoView({ block: 'start' });
  }, [selectedId, detail.status]);

  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const clearFilters = () => setFilters(EMPTY_FILTERS);
  const openCourse = (id) => setSearchParams({ course: id });
  // Closing goes back to the row that was open, so the admin keeps their place in the list.
  const closeCourse = () => {
    const row = document.querySelector('.courses-table .tr.sel');
    setSearchParams({});
    requestAnimationFrame(() => row?.focus());
  };

  const changeSort = (key) =>
    setSort((current) =>
      current.sortBy === key ? { sortBy: key, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: 'asc' }
    );

  const courses = list.data;

  const shown = useMemo(() => {
    // "csen501" finds "CSEN 501" too.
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
  }, [courses, filters, sort]);

  const activeFilters = [
    filters.search.trim() && `Search: ${filters.search.trim()}`,
    filters.type && `Type: ${filters.type}`,
    filters.major && `Major: ${filters.major}`,
    filters.semester && `Semester ${filters.semester}`,
    filters.season && `Offered in: ${filters.season}`
  ].filter(Boolean);
  const hasFilters = activeFilters.length > 0;
  const isLoading = list.status === 'loading';
  const loadFailed = list.status === 'error';
  const typeCounts = COURSE_TYPES.map((type) => `${courses.filter((c) => c.courseType === type).length} ${type.toLowerCase()}`).join(' · ');

  const askDelete = (course) => {
    setDeleteError('');
    setConfirming(course);
  };

  const closeConfirm = useCallback(() => {
    setConfirming(null);
    setDeleteError('');
  }, []);

  const deleteCourse = async () => {
    if (!confirming || deleting) return;
    const course = confirming;
    setDeleting(true);
    setDeleteError('');
    try {
      await coursesApi.remove(course._id);
      setList((prev) => ({ ...prev, data: prev.data.filter((c) => c._id !== course._id) }));
      setConfirming(null);
      setSearchParams({});
      setToast(`${course.courseCode} was deleted from the course catalogue.`);
      requestAnimationFrame(() => document.getElementById('course-search')?.focus());
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);

  return (
    <Shell
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE']}
      backTo="/"
      tip="Search or filter the catalogue, then open a course to see, edit or delete it."
      keybar={[
        { label: 'RESULTS', value: loadFailed ? 'Not loaded' : `${shown.length} of ${courses.length} courses` },
        { label: 'TYPES', value: list.status === 'ready' ? typeCounts : '–' },
        { label: 'HELP', value: 'A course that is still in use cannot be deleted' }
      ]}
    >
      <PageHead
        title="Course catalogue"
        subtitle="Every course in the curriculum, with its credit hours, majors, seasons and prerequisites."
        actions={
          <Link className="btn pri" to="/admin/courses/new">
            <i className="ic ic-plus" aria-hidden="true" />
            New course
          </Link>
        }
      />

      <Window title="Search and filters" icon="search">
        <form className="col" onSubmit={(event) => event.preventDefault()} role="search" aria-label="Search and filter courses">
          <div className="row wrap courses-filters">
            <Field
              id="course-search"
              label="Search"
              type="search"
              value={filters.search}
              onChange={(event) => setFilter('search', event.target.value)}
              placeholder="Course code (CSEN 501) or name"
              autoComplete="off"
              className="courses-search"
            />
            <Field id="course-type" label="Type" as="select" value={filters.type} onChange={(event) => setFilter('type', event.target.value)}>
              <option value="">All types</option>
              {COURSE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {TYPE_STYLE[type].label}
                </option>
              ))}
            </Field>
            <Field id="course-major" label="Major" as="select" value={filters.major} onChange={(event) => setFilter('major', event.target.value)}>
              <option value="">All majors</option>
              {MAJORS.map((major) => (
                <option key={major} value={major}>
                  {major}
                </option>
              ))}
            </Field>
            <Field
              id="course-semester"
              label="Semester"
              as="select"
              value={filters.semester}
              onChange={(event) => setFilter('semester', event.target.value)}
            >
              <option value="">Any semester</option>
              {SEMESTERS.map((semester) => (
                <option key={semester} value={String(semester)}>
                  Semester {semester}
                </option>
              ))}
            </Field>
            <Field id="course-season" label="Offered in" as="select" value={filters.season} onChange={(event) => setFilter('season', event.target.value)}>
              <option value="">Any season</option>
              {SEASONS.map((season) => (
                <option key={season} value={season}>
                  {season}
                </option>
              ))}
            </Field>
            <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={clearFilters} disabled={!hasFilters}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear filters
            </button>
          </div>
        </form>
      </Window>

      {loadFailed && <ErrorAlert title="Could not load the catalogue" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <div className="courses-layout">
        <Window
          title="COURSES.DB"
          icon="book"
          bodyClassName="win-b col"
          footer={
            <span className="mut" aria-live="polite">
              {isLoading ? 'Loading…' : loadFailed ? 'Not loaded' : `${shown.length} ${shown.length === 1 ? 'course' : 'courses'}`}
              {hasFilters && !isLoading && !loadFailed && ` (of ${courses.length})`}
            </span>
          }
        >
          {hasFilters && (
            <div className="row wrap" aria-label="Active filters">
              {activeFilters.map((text) => (
                <span key={text} className="chip blue plain">
                  {text}
                </span>
              ))}
            </div>
          )}

          {loadFailed ? (
            <p className="mut" role="status">
              The course catalogue is not available right now.
            </p>
          ) : (
            <DataTable
              label="Course catalogue"
              className="courses-table"
              columns={COLUMNS}
              rows={shown}
              getRowKey={(c) => c._id}
              onRowClick={(c) => openCourse(c._id)}
              getRowLabel={(c) => `Open ${c.courseCode} details`}
              selectedKey={selectedId}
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

        {selectedId && (
          <section ref={detailRef} tabIndex={-1} className="win courses-detail" aria-labelledby="course-detail-title">
            <div className="win-t">
              <span className="t" id="course-detail-title">
                <i className="ic ic-book" aria-hidden="true" />
                Course details
              </span>
              <button type="button" className="btn sm" onClick={closeCourse} aria-label="Close course details">
                <i className="ic ic-x" aria-hidden="true" />
              </button>
            </div>
            <div className="win-b">
              {detail.status === 'loading' && (
                <p className="px" role="status">
                  Loading
                  <span className="cur" />
                </p>
              )}
              {detail.status === 'error' && <ErrorAlert title="Could not open this course" message={detail.error} />}
              {detail.status === 'ready' && (
                <CourseDetail course={detail.data} dependents={requiredBy(detail.data._id, courses)} catalogueReady={list.status === 'ready'} onDelete={askDelete} />
              )}
            </div>
          </section>
        )}
      </div>

      {confirming && (
        <Modal title="Delete course?" icon="warn" onClose={closeConfirm} busy={deleting}>
          <dl className="dl">
            <dt>Course</dt>
            <dd>{confirming.courseCode}</dd>
            <dt>Name</dt>
            <dd>{confirming.courseName}</dd>
            <dt>Credit hours</dt>
            <dd>{hoursLabel(confirming.creditHours)}</dd>
          </dl>
          <div className="alert warn">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>{confirming.courseCode} will be removed from the course catalogue. This cannot be undone.</span>
              <span>A course that offerings, schedules, transcripts or requests still use cannot be deleted. The system checks this first.</span>
            </div>
          </div>
          {deleteError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not delete the course</b>
                <span className="courses-break">{deleteError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row courses-actions">
            <button type="button" className="btn" onClick={closeConfirm} disabled={deleting} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={deleteCourse} disabled={deleting}>
              <i className="ic ic-x" aria-hidden="true" />
              {deleting ? 'Deleting…' : 'Delete course'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}

function CourseLinks({ courses, empty }) {
  if (!courses.length) return empty;
  return (
    <span className="row wrap" style={{ gap: 8 }}>
      {courses.map((c) => (
        <Link key={c._id} className="tag" to={`/admin/courses?course=${c._id}`} title={c.courseName} aria-label={`Open ${c.courseCode}, ${c.courseName}`}>
          {c.courseCode}
        </Link>
      ))}
    </span>
  );
}

function CourseDetail({ course, dependents, catalogueReady, onDelete }) {
  // Deleting a prerequisite would break the courses that need it, so say which ones before the admin tries.
  const deleteBlocked = dependents.length > 0 || !catalogueReady;
  const deleteReason =
    dependents.length > 0
      ? `Cannot delete: ${codeList(dependents)} ${dependents.length === 1 ? 'lists' : 'list'} it as a prerequisite. Edit ${dependents.length === 1 ? 'that course' : 'those courses'} first.`
      : !catalogueReady
        ? 'The catalogue must load first, to check which courses need this one.'
        : '';

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 12 }}>
        <h2 className="h2">{course.courseCode}</h2>
        <TypeChip type={course.courseType} />
      </div>

      <dl className="dl">
        <dt>Course name</dt>
        <dd>{course.courseName}</dd>
        <dt>Credit hours</dt>
        <dd>{hoursLabel(course.creditHours)}</dd>
        <dt>Course type</dt>
        <dd>{TYPE_STYLE[course.courseType]?.label || course.courseType || '—'}</dd>
        <dt>Faculty / major</dt>
        <dd>
          {course.facultyMajor?.length ? (
            <span className="row wrap" style={{ gap: 8 }}>
              {course.facultyMajor.map((major) => (
                <span key={major} className="tag">
                  {major}
                </span>
              ))}
            </span>
          ) : (
            '—'
          )}
        </dd>
        <dt>Recommended semester</dt>
        <dd>{course.recommendedSemester ? `Semester ${course.recommendedSemester}` : '—'}</dd>
        <dt>Offered in</dt>
        <dd>
          {course.offeringSeason?.length ? (
            <span className="row wrap" style={{ gap: 8 }}>
              {course.offeringSeason.map((season) => (
                <span key={season} className="tag">
                  {season}
                </span>
              ))}
            </span>
          ) : (
            '—'
          )}
        </dd>
        <dt>Prerequisites</dt>
        <dd>
          <CourseLinks courses={course.prerequisites || []} empty="None. Students can take it without passing another course first." />
        </dd>
        <dt>Prerequisite of</dt>
        <dd>
          <CourseLinks courses={dependents} empty={catalogueReady ? 'No course needs it as a prerequisite.' : '—'} />
        </dd>
        <dt>Last updated</dt>
        <dd>{course.updatedAt ? formatDate(course.updatedAt) : '—'}</dd>
      </dl>

      <hr className="divider" />

      <div className="row wrap courses-actions">
        {deleteReason && <span className="help">{deleteReason}</span>}
        <span className="sp" />
        <button type="button" className="btn dan" onClick={() => onDelete(course)} disabled={deleteBlocked}>
          <i className="ic ic-x" aria-hidden="true" />
          Delete course
        </button>
        <Link className="btn pri" to={`/admin/courses/${course._id}/edit`}>
          <i className="ic ic-file" aria-hidden="true" />
          Edit course
        </Link>
      </div>
    </div>
  );
}
