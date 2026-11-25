import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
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
      <div className="col u-gap-8">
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

export default function AcademicTermsPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState({ search: '', season: '', status: '' });
  const [sortDir, setSortDir] = useState('desc');
  const [toast, setToast] = useState('');
  const [createdId, setCreatedId] = useState(undefined);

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

  const hasFilters = Boolean(filters.search.trim() || filters.season || filters.status);
  const isLoading = list.status === 'loading';
  const loadFailed = list.status === 'error';
  const current = terms.find((t) => termStatus(t).label === 'Current');

  const closeToast = useCallback(() => setToast(''), []);

  return (
    <Shell
      path={['ADMINISTRATOR', 'ACADEMIC_TERMS']}
      showBack={false}
      help="Create a term before adding its course offerings. Its deadlines decide when students can still make changes."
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

      {loadFailed && <ErrorAlert title="Could not load the terms" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <Window label="Academic terms" bodyClassName={null}>
        <FilterBar
          id="terms"
          search={{ label: 'Search by year or season', placeholder: 'Search by year or season, e.g. 2027 or Winter', value: filters.search, onChange: (value) => setFilter('search', value) }}
          filters={[
            { key: 'season', label: 'Season', inline: true, value: filters.season, options: SEASONS.map((x) => ({ value: x, label: x })), onChange: (value) => setFilter('season', value) },
            { key: 'status', label: 'Status', inline: true, value: filters.status, options: STATUSES.map((x) => ({ value: x, label: x })), onChange: (value) => setFilter('status', value) }
          ]}
          onClearAll={clearFilters}
        />
        {!loadFailed && <ResultCaption loading={isLoading} shown={shown.length} total={terms.length} noun={terms.length === 1 ? 'term' : 'terms'} extra={current ? `Current: ${termName(current)}` : null} />}
        {loadFailed ? (
          <p className="mut win-b" role="status">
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
