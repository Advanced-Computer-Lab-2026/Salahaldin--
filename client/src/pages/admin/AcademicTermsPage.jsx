import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import FilterBar, { ResultCaption } from '../../components/ui/FilterBar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { SEASONS, daysUntil, termName, termStatus } from '../../utils/academicTerms.js';
import './AcademicTermsPage.css';

const STATUSES = ['Current', 'Upcoming', 'Past'];
const statusOf = (t) => (termStatus(t).label === 'Ended' ? 'Past' : termStatus(t).label);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = (value) => {
  const text = formatDate(value);
  return text.replace(/\s\d{4}$/, '');
};
const span = (from, to) => {
  const a = formatDate(from);
  const b = formatDate(to);
  return a.slice(-4) === b.slice(-4) ? `${a.slice(0, -5)} – ${b}` : `${a} – ${b}`;
};

const COLUMNS = [
  {
    key: 'term',
    header: 'Term',
    width: 'minmax(0,1.3fr)',
    render: (t) => (
      <>
        <span className="nm">{termName(t)}</span>
        <span className="sub">{span(t.termStart, t.termEnd)}</span>
      </>
    )
  },
  { key: 'teaching', header: 'Teaching', width: 'minmax(0,1fr)', render: (t) => `${shortDay(t.teachingStart)} – ${shortDay(t.teachingEnd)}` },
  { key: 'advising', header: 'Advising deadline', width: '150px', render: (t) => shortDay(t.advisingDeadline) },
  { key: 'swap', header: 'Swap deadline', width: '140px', render: (t) => shortDay(t.normalSwapDeadline) },
  { key: 'status', header: 'Status', width: '110px', render: (t) => statusOf(t) }
];

function DeskCalendar({ term }) {
  const days = daysUntil(term.advisingDeadline);
  if (days == null || days < 0) return null;
  const d = new Date(term.advisingDeadline);
  return (
    <div className="tm-desk" aria-label="Advising deadline">
      <span className="tm-m">{MONTHS[d.getUTCMonth()]}</span>
      <span className="tm-d">{d.getUTCDate()}</span>
      <span className="tm-t">
        <b className="u-fw-400">Advising deadline</b>
        <span className="sub">
          {termName(term)} · {days === 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`}
        </span>
      </span>
    </div>
  );
}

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
    return terms
      .filter((t) => !filters.season || t.season === filters.season)
      .filter((t) => !filters.status || statusOf(t) === filters.status)
      .filter((t) => !query || termName(t).toLowerCase().includes(query))
      .sort((a, b) => new Date(b.termStart) - new Date(a.termStart));
  }, [terms, filters]);
  // The shared list footer: Show 5/10/25/50 and the pages.
  const { pageRows, pager } = usePagedRows(shown, { id: 'terms', resetKey: JSON.stringify(filters) });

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
        subtitle="Each term’s dates decide when students can still make changes"
        actions={
          <>
            {current && <DeskCalendar term={current} />}
            <Link className="btn pri" to="/admin/terms/new">
              New term →
            </Link>
          </>
        }
      />

      {loadFailed && <ErrorAlert title="Could not load the terms" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />}

      <section className="win" aria-label="Academic terms">
        <FilterBar
          compact
          id="terms"
          search={{
            label: 'Search by year or season',
            placeholder: 'Year or season, e.g. 2027 or Winter',
            value: filters.search,
            onChange: (value) => setFilter('search', value)
          }}
          filters={[
            {
              key: 'season',
              label: 'Season',
              inline: true,
              value: filters.season,
              options: SEASONS.map((x) => ({ value: x, label: x })),
              onChange: (value) => setFilter('season', value)
            },
            {
              key: 'status',
              label: 'Status',
              inline: true,
              value: filters.status,
              options: STATUSES.map((x) => ({ value: x, label: x })),
              onChange: (value) => setFilter('status', value)
            }
          ]}
          onClearAll={clearFilters}
        />
        {!loadFailed && <ResultCaption loading={isLoading} shown={shown.length} total={terms.length} always noun="terms" />}
        {loadFailed ? (
          <p className="mut win-b" role="status">
            The academic terms are not available right now.
          </p>
        ) : (
          <>
            <DataTable
              label="Academic terms"
              className="terms-table"
              columns={COLUMNS}
              rows={pageRows}
              getRowKey={(t) => t._id}
              onRowClick={(t) => navigate(`/admin/terms/${t._id}/edit`)}
              getRowLabel={(t) => `Edit ${termName(t)}`}
              selectedKey={createdId}
              loading={isLoading}
              emptyTitle={hasFilters ? 'No matches' : 'No terms'}
              emptyMessage={hasFilters ? 'Try clearing a filter.' : 'Create the first term with New term.'}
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
