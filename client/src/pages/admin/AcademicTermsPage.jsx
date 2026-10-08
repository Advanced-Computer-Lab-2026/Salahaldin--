import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { SEASONS, dateRange, deadlineOpen, termName, termStatus } from '../../utils/academicTerms.js';
import './AcademicTermsPage.css';

const STATUSES = ['Current', 'Upcoming', 'Ended'];

function Deadline({ date }) {
  const open = deadlineOpen(date);
  return (
    <span className="terms-deadline">
      {formatDate(date)}
      <span className={`chip ${open ? 'amber' : ''}`.trim()}>{open ? 'Open' : 'Closed'}</span>
    </span>
  );
}

const COLUMNS = [
  {
    key: 'term',
    header: 'Term',
    width: 'minmax(0,1.3fr)',
    sortKey: 'termStart',
    render: (t) => (
      <>
        {termName(t)}
        <span className="sub">{dateRange(t.termStart, t.termEnd)}</span>
      </>
    )
  },
  { key: 'teaching', header: 'Teaching', width: 'minmax(0,1.2fr)', render: (t) => dateRange(t.teachingStart, t.teachingEnd) },
  { key: 'advising', header: 'Advising deadline', width: '210px', render: (t) => <Deadline date={t.advisingDeadline} /> },
  { key: 'swap', header: 'Swap deadline', width: '210px', render: (t) => <Deadline date={t.normalSwapDeadline} /> },
  {
    key: 'status',
    header: 'Status',
    width: '130px',
    render: (t) => {
      const status = termStatus(t);
      return <span className={`chip ${status.chip}`.trim()}>{status.label}</span>;
    }
  },
  // The whole row is the button (THEME 7.9); this only shows what clicking it does.
  {
    key: 'edit',
    header: '',
    width: '96px',
    render: () => (
      <span className="terms-edit px" aria-hidden="true">
        <i className="ic ic-file" />
        Edit
      </span>
    )
  }
];

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">{title}</b>
        <span>{message}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

// Admin "Academic terms" page: every term with its six dates. New term (req 16) and a row click (req 17, edit)
// both open TermFormPage.
export default function AcademicTermsPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState({ search: '', season: '', status: '' });
  const [sortDir, setSortDir] = useState('desc');
  const [toast, setToast] = useState('');
  const [createdId, setCreatedId] = useState(undefined);

  // Set by TermFormPage after a save: confirm it and highlight the new term.
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    setCreatedId(location.state.termId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    academicTermsApi
      .list({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const terms = list.data;

  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    const factor = sortDir === 'asc' ? 1 : -1;
    return terms
      .filter((t) => !filters.season || t.season === filters.season)
      .filter((t) => !filters.status || termStatus(t).label === filters.status)
      .filter((t) => !query || termName(t).toLowerCase().includes(query))
      .sort((a, b) => factor * (new Date(a.termStart) - new Date(b.termStart)));
  }, [terms, filters, sortDir]);

  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const clearFilters = () => setFilters({ search: '', season: '', status: '' });

  const activeFilters = [
    filters.search.trim() && `Search: ${filters.search.trim()}`,
    filters.season && `Season: ${filters.season}`,
    filters.status && `Status: ${filters.status}`
  ].filter(Boolean);
  const hasFilters = activeFilters.length > 0;
  const isLoading = list.status === 'loading';
  const loadFailed = list.status === 'error';
  const current = terms.find((t) => termStatus(t).label === 'Current');

  const closeToast = useCallback(() => setToast(''), []);

  return (
    <Shell
      path={['ADMINISTRATOR', 'ACADEMIC_TERMS']}
      showBack={false}
      backTo="/"
      tip="Create a term before adding its course offerings. Its deadlines decide when students can still make changes."
      keybar={[
        { label: 'CURRENT', value: current ? termName(current) : 'No current term' },
        { label: 'RESULTS', value: loadFailed ? 'Not loaded' : `${shown.length} of ${terms.length} terms` },
        { label: 'HELP', value: 'Actions are blocked after their deadline' }
      ]}
    >
      <PageHead
        title="Academic terms"
        subtitle="Each term's dates, teaching period, advising deadline and whole-schedule swap deadline."
        actions={
          <Link className="btn pri" to="/admin/terms/new">
            <i className="ic ic-plus" aria-hidden="true" />
            New term
          </Link>
        }
      />

      <Window title="Search and filters" icon="search">
        <form className="row wrap terms-filters" onSubmit={(event) => event.preventDefault()} role="search" aria-label="Search and filter terms">
          <Field
            id="term-search"
            label="Search"
            type="search"
            value={filters.search}
            onChange={(event) => setFilter('search', event.target.value)}
            placeholder="Year or season, e.g. 2027 or Winter"
            autoComplete="off"
            className="terms-search"
          />
          <Field id="term-season" label="Season" as="select" value={filters.season} onChange={(event) => setFilter('season', event.target.value)}>
            <option value="">All seasons</option>
            {SEASONS.map((season) => (
              <option key={season} value={season}>
                {season}
              </option>
            ))}
          </Field>
          <Field id="term-status" label="Status" as="select" value={filters.status} onChange={(event) => setFilter('status', event.target.value)}>
            <option value="">Any status</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </Field>
          <button type="button" className="btn" style={{ alignSelf: 'flex-end' }} onClick={clearFilters} disabled={!hasFilters}>
            <i className="ic ic-x" aria-hidden="true" />
            Clear filters
          </button>
        </form>
      </Window>

      {loadFailed && <ErrorAlert title="Could not load the terms" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <Window
        title="TERMS.DB"
        icon="clock"
        bodyClassName="win-b col"
        footer={
          <span className="mut" aria-live="polite">
            {isLoading ? 'Loading…' : loadFailed ? 'Not loaded' : `${shown.length} ${shown.length === 1 ? 'term' : 'terms'}`}
            {hasFilters && !isLoading && !loadFailed && ` (of ${terms.length})`}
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
            The academic terms are not available right now.
          </p>
        ) : (
          <DataTable
            label="Academic terms"
            className="terms-table"
            columns={COLUMNS}
            rows={shown}
            getRowKey={(t) => t._id}
            onRowClick={(t) => navigate(`/admin/terms/${t._id}/edit`)}
            getRowLabel={(t) => `Edit ${termName(t)}`}
            selectedKey={createdId}
            sort={{ sortBy: 'termStart', sortDir }}
            onSort={() => setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))}
            loading={isLoading}
            emptyTitle={hasFilters ? 'No matches' : 'No terms'}
            emptyMessage={hasFilters ? 'Try clearing a filter.' : 'Create the first term with New term.'}
          />
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
