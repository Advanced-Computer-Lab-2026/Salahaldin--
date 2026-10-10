import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { termsApi } from '../../services/offeringsApi.js';
import { templatesApi } from '../../services/templatesApi.js';
import { MAJORS, defaultTerm, sortTerms, termLabel } from '../../utils/offerings.js';
import { SEMESTERS, templateName } from '../../utils/templates.js';
import { formatDate } from '../../utils/formatDate.js';
import './TemplatesPage.css';

const EMPTY_FILTERS = { major: '', semester: '' };

const byGroup = (a, b) =>
  String(a.major).localeCompare(String(b.major)) || (a.semester ?? 0) - (b.semester ?? 0) || (a.groupNumber ?? 0) - (b.groupNumber ?? 0);

const SORTERS = {
  group: byGroup,
  hours: (a, b) => (a.totalCreditHours ?? 0) - (b.totalCreditHours ?? 0) || byGroup(a, b),
  students: (a, b) => (a.assignedStudents ?? 0) - (b.assignedStudents ?? 0) || byGroup(a, b),
  updated: (a, b) => new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0) || byGroup(a, b)
};

const TABLE_COLUMNS = [
  {
    key: 'group',
    header: 'Study group',
    width: 'minmax(0,1.2fr)',
    sortKey: 'group',
    render: (t) => (
      <Link to={`/coordinator/templates/${t._id}/edit`} aria-label={`Edit the ${templateName(t)} template`}>
           {templateName(t)}
         </Link>
       )
     },
  {
    key: 'courses',
    header: 'Courses',
    width: 'minmax(0,2fr)',
    render: (t) => (
      <>
        {t.courses
          .map((c) => c.course?.courseCode)
          .filter(Boolean)
          .join(', ') || '—'}
        <span className="sub">
          {t.courses.length} {t.courses.length === 1 ? 'course' : 'courses'}
        </span>
      </>
    )
  },
    { key: 'hours', header: 'Credit hrs', width: '130px', sortKey: 'hours', render: (t) => t.totalCreditHours ?? '—' },
    {
      key: 'students',
      header: 'Students',
      width: '180px',
      sortKey: 'students',
      render: (t) => (
        <span className="row templates-students">
          <span className="templates-count">{t.assignedStudents ?? 0}</span>
          <Link className="btn sm" to={`/coordinator/templates/${t._id}/students`} aria-label={`Assign students to ${templateName(t)}`}>
            <i className="ic ic-user" aria-hidden="true" />
            Assign
          </Link>
        </span>
      )
    },
  { key: 'updated', header: 'Updated', width: '130px', sortKey: 'updated', render: (t) => (t.updatedAt ? formatDate(t.updatedAt) : '—') }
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

// Coordinator "Schedule templates": the standard schedule templates of a term, one per major,
// semester and study group. req 28 adds them from here ("New template"); req 29 edits one (click its row).
export default function TemplatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // A message from the page that sent the Coordinator here (shown once, then cleared).
  const toast = location.state?.toast || '';
  const createdId = location.state?.createdId;
  const closeToast = useCallback(() => navigate({ search: location.search }, { replace: true, state: null }), [navigate, location.search]);
  const termId = searchParams.get('term') || '';

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [list, setList] = useState({ status: 'idle', data: [], error: '' });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = useState({ sortBy: 'group', sortDir: 'asc' });
  const [reloadKey, setReloadKey] = useState(0);

  // Terms for the picker. With no term (or an unknown one) in the URL, open the current term.
  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        const fallback = defaultTerm(sorted);
        if (fallback && !sorted.some((t) => t._id === termId)) setSearchParams({ term: fallback._id }, { replace: true });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  // Templates of the chosen term.
  useEffect(() => {
    if (!termId) {
      setList({ status: 'idle', data: [], error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    templatesApi
      .list(termId, { signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: data?.templates || [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [termId, reloadKey]);

  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const chooseTerm = (id) => {
    setFilters(EMPTY_FILTERS);
    setSearchParams(id ? { term: id } : {});
  };

  const templates = list.data;
  const shown = useMemo(
    () =>
      templates
        .filter((t) => !filters.major || t.major === filters.major)
        .filter((t) => !filters.semester || t.semester === Number(filters.semester))
        .sort((a, b) => (sort.sortDir === 'asc' ? 1 : -1) * SORTERS[sort.sortBy](a, b)),
    [templates, filters, sort]
  );

  const toggleSort = (key) =>
    setSort((prev) => ({ sortBy: key, sortDir: prev.sortBy === key && prev.sortDir === 'asc' ? 'desc' : 'asc' }));

  const activeFilters = [filters.major && `Major: ${filters.major}`, filters.semester && `Semester: ${filters.semester}`].filter(Boolean);
  const hasFilters = activeFilters.length > 0;
  const currentTerm = terms.data.find((t) => t._id === termId);
  const isLoading = list.status === 'loading';
  // When loading fails, the alert explains it; the table must not also claim the term has no templates.
  const loadFailed = list.status === 'error' || (terms.status === 'error' && !termId);
  const assignedTotal = templates.reduce((sum, t) => sum + (t.assignedStudents || 0), 0);

  return (
    <Shell
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES']}
      tip="Each study group of normal students gets one standard schedule per term. Click a template to change it."
      keybar={[
        { label: 'TERM', value: termLabel(currentTerm) },
        { label: 'TEMPLATES', value: loadFailed ? 'Not loaded' : `${shown.length} of ${templates.length}` },
        { label: 'STUDENTS', value: loadFailed ? 'Not loaded' : `${assignedTotal} assigned` }
      ]}
    >
      <PageHead
        title="Schedule templates"
        subtitle="Standard schedules for normal students, by major, semester and study group."
        actions={
          <Link className="btn pri" to={termId ? `/coordinator/templates/new?term=${termId}` : '/coordinator/templates/new'}>
            <i className="ic ic-plus" aria-hidden="true" />
            New template
          </Link>
        }
      />

      {terms.status === 'error' && <ErrorAlert title="Could not load terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <Window title="Term and filters" icon="search">
        <form className="col" onSubmit={(event) => event.preventDefault()} role="search" aria-label="Filter templates">
          <div className="row wrap templates-filters">
            <Field
              id="template-term"
              label="Term"
              as="select"
              value={termId}
              onChange={(event) => chooseTerm(event.target.value)}
              disabled={terms.status !== 'ready' || terms.data.length === 0}
              help={terms.status === 'ready' && terms.data.length === 0 ? 'No terms exist yet. The Administrator creates them.' : undefined}
            >
              {terms.status === 'loading' && <option value="">Loading terms…</option>}
              {terms.status === 'ready' && terms.data.length === 0 && <option value="">No terms</option>}
              {terms.data.map((term) => (
                <option key={term._id} value={term._id}>
                  {termLabel(term)}
                </option>
              ))}
            </Field>
            <Field id="template-major" label="Major" as="select" value={filters.major} onChange={(event) => setFilter('major', event.target.value)}>
              <option value="">All majors</option>
              {MAJORS.map((major) => (
                <option key={major} value={major}>
                  {major}
                </option>
              ))}
            </Field>
            <Field
              id="template-semester"
              label="Semester"
              as="select"
              value={filters.semester}
              onChange={(event) => setFilter('semester', event.target.value)}
            >
              <option value="">All semesters</option>
              {SEMESTERS.map((semester) => (
                <option key={semester} value={semester}>
                  Semester {semester}
                </option>
              ))}
            </Field>
            <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={() => setFilters(EMPTY_FILTERS)} disabled={!hasFilters}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear filters
            </button>
          </div>
        </form>
      </Window>

      {list.status === 'error' && <ErrorAlert title="Could not load templates" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <Window
        title={`Templates · ${termLabel(currentTerm)}`}
        icon="cal"
        bodyClassName="win-b col"
        footer={
          <span className="mut" aria-live="polite">
            {isLoading ? 'Loading…' : loadFailed ? 'Not loaded' : `${shown.length} ${shown.length === 1 ? 'template' : 'templates'}`}
            {hasFilters && !isLoading && !loadFailed && ` (of ${templates.length})`}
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
            The templates list is not available right now.
          </p>
        ) : (
          <DataTable
            label="Schedule templates"
            className="templates-table"
            columns={TABLE_COLUMNS}
            rows={shown}
            getRowKey={(t) => t._id}
            selectedKey={createdId}
            onRowPick={(t) => navigate(`/coordinator/templates/${t._id}/edit`)}
            sort={sort}
            onSort={toggleSort}
            loading={isLoading}
            emptyTitle={hasFilters ? 'No matches' : 'No templates'}
            emptyMessage={
              hasFilters
                ? 'Try clearing a filter.'
                : termId
                  ? 'No study group has a template in this term yet. Use "New template" to add the first one.'
                  : 'Pick a term to see its templates.'
            }
          />
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} duration={8000} />
    </Shell>
  );
}