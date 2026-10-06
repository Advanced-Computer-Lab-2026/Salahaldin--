import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { defaultTerm, seatsLeftByType, slotSummary, sortTerms, statusChip, termLabel } from '../../utils/offerings.js';
import { readListView, saveListView } from '../../utils/listView.js';
import './OfferingsPage.css';

const EMPTY_FILTERS = { search: '', status: '', major: '' };
// Where the list remembers its filters while an offering's details page is open (see utils/listView.js).
const OFFERINGS_VIEW_KEY = 'usms:offerings-view';

const TABLE_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    render: (o) => (
      <>
        {o.course?.courseCode || '—'}
        <span className="sub">{o.course?.courseName}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hrs', width: '64px', render: (o) => o.course?.creditHours ?? '—' },
  {
    key: 'instructors',
    header: 'Instructors',
    width: 'minmax(0,1.2fr)',
    render: (o) => (o.instructors?.length ? o.instructors.join(', ') : <span className="mut">Not set</span>)
  },
  { key: 'slots', header: 'Slots', width: 'minmax(0,1fr)', render: (o) => slotSummary(o.slots) },
  { key: 'seats', header: 'Seats left', width: 'minmax(0,1fr)', render: (o) => seatsLeftByType(o.slots) },
  {
    key: 'status',
    header: 'Status',
    width: '160px',
    render: (o) => <span className={statusChip(o.publicationStatus)}>{o.publicationStatus || 'Unpublished'}</span>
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

// Admin "Offerings" page. req 23: list a term's course offerings; a row opens the offering's own
// details page (OfferingDetailsPage) with all its slots.
export default function OfferingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // A message from the page that sent the admin here (shown once, then cleared).
  const toast = location.state?.toast || '';
  const closeToast = useCallback(() => navigate({ search: location.search }, { replace: true, state: null }), [navigate, location.search]);
  const termId = searchParams.get('term') || '';

  // Coming back from an offering's details page: start with the filters the list had then.
  const [saved] = useState(() => {
    const view = readListView(OFFERINGS_VIEW_KEY);
    return view.lastOpened ? view : {};
  });

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [list, setList] = useState({ status: 'idle', data: [], error: '' });
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, ...saved.filters }));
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

  // Offerings of the chosen term.
  useEffect(() => {
    if (!termId) {
      setList({ status: 'idle', data: [], error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    offeringsApi
      .list(termId, { signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: data || [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [termId, reloadKey]);

  // Back from an offering's details page: put focus (and the scroll) on the row that was opened.
  useEffect(() => {
    if (list.status !== 'ready' || !saved.lastOpened) return;
    saveListView(OFFERINGS_VIEW_KEY, {});
    const offering = list.data.find((o) => o._id === saved.lastOpened);
    if (offering) document.querySelector(`[aria-label="Open ${offering.course?.courseCode || 'offering'} details"]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.status]);

  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const clearFilters = () => setFilters(EMPTY_FILTERS);
  const chooseTerm = (id) => {
    setFilters(EMPTY_FILTERS);
    setSearchParams(id ? { term: id } : {});
  };
  const openOffering = (offering) => {
    saveListView(OFFERINGS_VIEW_KEY, { filters, lastOpened: offering._id });
    navigate(`/admin/offerings/${offering._id}`);
  };

  const offerings = list.data;
  const majors = useMemo(
    () => [...new Set(offerings.flatMap((o) => (o.eligibleGroups || []).map((g) => g.major).filter(Boolean)))].sort(),
    [offerings]
  );

  // A term has a manageable number of offerings, so search and filters run in the browser.
  const shown = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return offerings
      .filter((o) => !filters.status || (o.publicationStatus || 'Unpublished') === filters.status)
      .filter((o) => !filters.major || (o.eligibleGroups || []).some((g) => g.major === filters.major))
      .filter((o) => {
        if (!query) return true;
        const text = [o.course?.courseCode, o.course?.courseName, ...(o.instructors || [])].join(' ').toLowerCase();
        return text.includes(query);
      })
      .sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)));
  }, [offerings, filters]);

  const activeFilters = [
    filters.search.trim() && `Search: ${filters.search.trim()}`,
    filters.status && `Status: ${filters.status}`,
    filters.major && `Major: ${filters.major}`
  ].filter(Boolean);
  const hasFilters = activeFilters.length > 0;
  const currentTerm = terms.data.find((t) => t._id === termId);
  const isLoading = list.status === 'loading';
  // When loading fails, the alert above explains it; the table must not also claim the term is empty.
  // A failed terms list only matters when no term is chosen yet, because the offerings can still load by URL.
  const loadFailed = list.status === 'error' || (terms.status === 'error' && !termId);
  const publishedCount = offerings.filter((o) => o.publicationStatus === 'Published').length;

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS']}
      backTo="/"
      tip="Pick a term, then open an offering to see all its lecture, tutorial and lab slots."
      keybar={[
        { label: 'TERM', value: termLabel(currentTerm) },
        { label: 'RESULTS', value: loadFailed ? 'Not loaded' : `${shown.length} of ${offerings.length} offerings` },
        { label: 'PUBLISHED', value: `${publishedCount}` }
      ]}
    >
      <PageHead
        title="Course offerings"
        subtitle="The courses taught in each term, with their slots and seats."
        actions={
          <Link className="btn pri" to={termId ? `/admin/offerings/new?term=${termId}` : '/admin/offerings/new'}>
            <i className="ic ic-plus" aria-hidden="true" />
            New offering
          </Link>
        }
      />

      {terms.status === 'error' && (
        <ErrorAlert title="Could not load terms" message={terms.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      <Window title="Term and filters" icon="search">
        <form className="col" onSubmit={(event) => event.preventDefault()} role="search" aria-label="Filter offerings">
          <div className="row wrap offerings-filters">
            <Field
              id="offering-term"
              label="Term"
              as="select"
              value={termId}
              onChange={(event) => chooseTerm(event.target.value)}
              disabled={terms.status !== 'ready' || terms.data.length === 0}
              help={terms.status === 'ready' && terms.data.length === 0 ? 'No terms exist yet. Create one under Academic terms first.' : undefined}
            >
              {terms.status === 'loading' && <option value="">Loading terms…</option>}
              {terms.status === 'ready' && terms.data.length === 0 && <option value="">No terms</option>}
              {terms.data.map((term) => (
                <option key={term._id} value={term._id}>
                  {termLabel(term)}
                </option>
              ))}
            </Field>
            <Field
              id="offering-search"
              label="Search"
              type="search"
              value={filters.search}
              onChange={(event) => setFilter('search', event.target.value)}
              placeholder="Course code (CSEN 501), name or instructor"
              autoComplete="off"
              className="offerings-search"
            />
            <Field id="offering-status" label="Status" as="select" value={filters.status} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">All statuses</option>
              <option value="Published">Published</option>
              <option value="Unpublished">Unpublished</option>
            </Field>
            <Field id="offering-major" label="Eligible major" as="select" value={filters.major} onChange={(event) => setFilter('major', event.target.value)}>
              <option value="">All majors</option>
              {majors.map((major) => (
                <option key={major} value={major}>
                  {major}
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

      {list.status === 'error' && (
        <ErrorAlert title="Could not load offerings" message={list.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      <Window
        title={`Offerings · ${termLabel(currentTerm)}`}
        icon="cal"
        bodyClassName="win-b col"
        footer={
          <span className="mut" aria-live="polite">
            {isLoading ? 'Loading…' : loadFailed ? 'Not loaded' : `${shown.length} ${shown.length === 1 ? 'offering' : 'offerings'}`}
            {hasFilters && !isLoading && !loadFailed && ` (of ${offerings.length})`}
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
            The offerings list is not available right now.
          </p>
        ) : (
          <DataTable
            label="Course offerings"
            className="offerings-table"
            columns={TABLE_COLUMNS}
            rows={shown}
            getRowKey={(o) => o._id}
            onRowClick={openOffering}
            getRowLabel={(o) => `Open ${o.course?.courseCode || 'offering'} details`}
            loading={isLoading}
            emptyTitle={hasFilters ? 'No matches' : 'No offerings'}
            emptyMessage={
              hasFilters
                ? 'Try clearing a filter or checking the spelling of your search.'
                : termId
                  ? 'No courses are offered in this term yet.'
                  : 'Pick a term to see its offerings.'
            }
          />
        )}
      </Window>

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
