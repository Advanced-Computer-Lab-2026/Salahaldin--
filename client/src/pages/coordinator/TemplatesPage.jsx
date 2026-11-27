import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import { ResultCaption } from '../../components/ui/FilterBar.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { termsApi } from '../../services/offeringsApi.js';
import { templatesApi } from '../../services/templatesApi.js';
import { MAJORS, defaultTerm, sortTerms, termLabel } from '../../utils/offerings.js';
import { SEMESTERS } from '../../utils/templates.js';
import { formatDay } from '../../utils/formatDate.js';
import './TemplatesPage.css';

const EMPTY_FILTERS = { major: '', semester: '' };

const byGroup = (a, b) =>
  String(a.major).localeCompare(String(b.major)) || (a.semester ?? 0) - (b.semester ?? 0) || (a.groupNumber ?? 0) - (b.groupNumber ?? 0);

export const shortName = (t) => `${t.major} ${t.semester} · T-${String(t.groupNumber ?? '').padStart(2, '0')}`;

const TABLE_COLUMNS = [
  {
    key: 'group',
    header: 'Study group',
    width: 'minmax(0,.9fr)',
    sortKey: 'group',
    render: (t) => (
      <>
        <Link className="tpl-stretch nm" to={`/coordinator/templates/${t._id}/edit`} aria-label={`Edit ${shortName(t)}`}>
          {shortName(t)}
        </Link>
        <span className="sub">
          {t.major} · Semester {t.semester}
        </span>
      </>
    )
  },
  {
    key: 'courses',
    header: 'Courses',
    width: 'minmax(0,1.8fr)',
    sortKey: 'courses',
    render: (t) =>
      t.courses
        .map((c) => c.course?.courseCode)
        .filter(Boolean)
        .join(', ') || '—'
  },
  { key: 'hours', header: 'Credit hours', width: '110px', align: 'center', sortKey: 'hours', render: (t) => t.totalCreditHours ?? '—' },
  { key: 'students', header: 'Students', width: '100px', align: 'center', sortKey: 'students', render: (t) => t.assignedStudents ?? 0 },
  { key: 'updated', header: 'Updated', width: '100px', align: 'center', sortKey: 'updated', render: (t) => (t.updatedAt ? formatDay(t.updatedAt) : '—') },
  {
    key: 'act',
    header: '',
    width: '214px',
    render: (t) => (
      <span className="tpl-act">
        <Link className="btn sm" to={`/coordinator/templates/${t._id}/students`} aria-label={`Assign students to ${shortName(t)}`}>
          Assign students →
        </Link>
      </span>
    )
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

export default function TemplatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = location.state?.toast || '';
  const createdId = location.state?.createdId;
  const closeToast = useCallback(() => navigate({ search: location.search }, { replace: true, state: null }), [navigate, location.search]);
  const termId = searchParams.get('term') || '';

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [list, setList] = useState({ status: 'idle', data: [], error: '' });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (terms.status !== 'ready' || terms.data.some((t) => t._id === termId)) return;
    const fallback = defaultTerm(terms.data);
    if (fallback) setSearchParams({ term: fallback._id }, { replace: true });
  }, [terms, termId, setSearchParams]);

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
  // Search, filters, sort by any column (newest change first to start), then pages.
  const [q, setQ] = useState('');
  const { sort, onSort, sortRows } = useSort('updated', 'desc', ['updated', 'students', 'hours']);
  const shown = useMemo(
    () =>
      sortRows(
        templates
          .filter((t) => !filters.major || t.major === filters.major)
          .filter((t) => !filters.semester || t.semester === Number(filters.semester))
          .filter((t) => {
            const needle = q.trim().toLowerCase();
            return !needle || `${shortName(t)} ${t.courses.map((c) => c.course?.courseCode).join(' ')}`.toLowerCase().includes(needle);
          })
          .sort(byGroup),
        {
          group: (t) => `${t.major} ${String(t.semester).padStart(2, '0')} ${shortName(t)}`,
          courses: (t) => t.courses.length,
          hours: (t) => t.totalCreditHours ?? 0,
          students: (t) => t.assignedStudents ?? 0,
          updated: (t) => new Date(t.updatedAt || 0).getTime()
        }
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [templates, filters, q, sort]
  );
  const { pageRows, pager } = usePagedRows(shown, { id: 'templates', resetKey: JSON.stringify([filters, q, sort, termId]) });

  const hasFilters = Boolean(filters.major || filters.semester);
  const currentTerm = terms.data.find((t) => t._id === termId);
  const isLoading = list.status === 'loading';
  const loadFailed = list.status === 'error' || (terms.status === 'error' && !termId);

  return (
    <Shell
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES', 'ALL_TEMPLATES']}
      help="Each study group of normal students gets one standard schedule per term. Click a template to change it."
    >
      <PageHead
        title="Schedule templates"
        subtitle="One standard schedule per study group of normal students, per term"
        actions={
          <Link className="btn pri" to={termId ? `/coordinator/templates/new?term=${termId}` : '/coordinator/templates/new'}>
            New template →
          </Link>
        }
      />

      {terms.status === 'error' && <ErrorAlert title="Could not load terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      {list.status === 'error' && <ErrorAlert title="Could not load templates" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <Window
        label={`Templates · ${termLabel(currentTerm)}`}
        bodyClassName={null}
        className="s3"
        footer={!loadFailed && !isLoading && shown.length > 0 ? <ListPager pager={pager} /> : null}
      >
        <DefsToolbar
          search={{ label: 'Search by study group or course code', placeholder: 'Study group or course code', value: q, onChange: setQ }}
          filters={[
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
            }
          ]}
          onClearAll={() => {
            setFilters(EMPTY_FILTERS);
            setQ('');
          }}
          lead={
            <Dropdown
              id="template-term"
              label="Term"
              value={termId}
              prefix
              anyLabel={null}
              options={terms.data.map((term) => ({ value: term._id, label: termLabel(term) }))}
              onChange={chooseTerm}
              disabled={terms.status !== 'ready' || terms.data.length === 0}
            />
          }
        />
        {terms.status === 'ready' && terms.data.length === 0 && <p className="help templates-note">No terms exist yet. The Administrator creates them.</p>}
        {!loadFailed && (
          <ResultCaption
            loading={isLoading}
            shown={shown.length}
            total={templates.length}
            always
            noun={`${templates.length === 1 ? 'template' : 'templates'}${currentTerm ? ` · ${termLabel(currentTerm)}` : ''}`}
          />
        )}
        {loadFailed ? (
          <p className="mut win-b" role="status">
            The templates list is not available right now.
          </p>
        ) : (
          <SortTable
            label="Schedule templates"
            className="templates-table tpl-table"
            columns={TABLE_COLUMNS}
            rows={pageRows}
            sort={sort}
            onSort={onSort}
            getRowKey={(t) => t._id}
            selectedKey={createdId}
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
