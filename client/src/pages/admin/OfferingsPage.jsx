import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { PUBLICATION_EFFECT, defaultTerm, seatsLeftByType, slotLeft, slotSummary, sortTerms, statusChip, termLabel } from '../../utils/offerings.js';
import { readListView, saveListView } from '../../utils/listView.js';
import './OfferingsPage.css';

const EMPTY_FILTERS = { search: '', status: '', major: '' };
// Where the list remembers its filters while an offering's details page is open (see utils/listView.js).
const OFFERINGS_VIEW_KEY = 'usms:offerings-view';

const DEFAULT_SORT = { sortBy: 'code', sortDir: 'asc' };

const SLOT_TYPE_NAMES = ['Lecture', 'Tutorial', 'Lab'];

function fewestSeats(slots = []) {
  const perType = SLOT_TYPE_NAMES.filter((type) => slots.some((slot) => slot.type === type)).map((type) =>
    slots.filter((slot) => slot.type === type).reduce((sum, slot) => sum + slotLeft(slot), 0)
  );
  return perType.length ? Math.min(...perType) : Infinity;
}

const byCode = (a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode));

const SORTERS = {
  code: byCode,
  seats: (a, b) => fewestSeats(a.slots) - fewestSeats(b.slots) || byCode(a, b),
  status: (a, b) => (a.publicationStatus || 'Unpublished').localeCompare(b.publicationStatus || 'Unpublished') || byCode(a, b)
};
const keepParts = (text) =>
  text.split(' · ').map((part, index) => (
    <span key={part + index}>
      {index > 0 && ' · '}
      <span className="offerings-part">{part}</span>
    </span>
  ));
const TABLE_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    sortKey: 'code',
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
  { key: 'slots', header: 'Slots', width: 'minmax(0,1fr)', render: (o) => keepParts(slotSummary(o.slots)) },
  { key: 'seats', header: 'Seats left', width: 'minmax(0,1fr)', sortKey: 'seats', render: (o) => keepParts(seatsLeftByType(o.slots)) },
  {
    key: 'status',
    header: 'Status',
    width: '160px',
    sortKey: 'status',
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
// req 27: "Publish or unpublish" turns the rows into tick boxes, so several offerings of the term can be published or
// unpublished at once. Each one is sent on its own; the server refuses to unpublish one that schedules use, and the
// page then lists which ones were refused and why.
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
  const [sort, setSort] = useState(() => (saved.sort && SORTERS[saved.sort.sortBy] ? saved.sort : DEFAULT_SORT));
  const [reloadKey, setReloadKey] = useState(0);
  // req 27: picking offerings to publish or unpublish, the confirmation, and the result of the last run.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [bulkTo, setBulkTo] = useState(null);
  const [bulk, setBulk] = useState({ running: false, done: 0, result: null });
  const [bulkToast, setBulkToast] = useState('');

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
    stopSelecting();
    setSearchParams(id ? { term: id } : {});
  };
  const openOffering = (offering) => {
    saveListView(OFFERINGS_VIEW_KEY, { filters, sort, lastOpened: offering._id });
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
      .sort((a, b) => (sort.sortDir === 'asc' ? 1 : -1) * SORTERS[sort.sortBy](a, b));
  }, [offerings, filters, sort]);

  const toggleSort = (key) =>
    setSort((prev) => ({ sortBy: key, sortDir: prev.sortBy === key && prev.sortDir === 'asc' ? 'desc' : 'asc' }));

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

  const statusOf = (o) => o.publicationStatus || 'Unpublished';
  const pickedOfferings = offerings.filter((o) => picked.has(o._id));
  // Only the picked offerings whose status would change are sent.
  const toChange = (status) => pickedOfferings.filter((o) => statusOf(o) !== status);
  const allShownPicked = shown.length > 0 && shown.every((o) => picked.has(o._id));

  function stopSelecting() {
    setSelecting(false);
    setPicked(new Set());
    setBulk({ running: false, done: 0, result: null });
  }
  const togglePick = (id) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleShown = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      shown.forEach((o) => (allShownPicked ? next.delete(o._id) : next.add(o._id)));
      return next;
    });

  // req 27: one request per offering, one after another, so the page can say which ones were refused.
  const runBulk = async () => {
    const targets = toChange(bulkTo);
    if (!bulkTo || bulk.running || targets.length === 0) return;
    setBulk({ running: true, done: 0, result: null });
    setBulkToast('');
    const failed = [];
    let changed = 0;
    for (const offering of targets) {
      try {
        await offeringsApi.setPublication(offering._id, bulkTo);
        changed += 1;
      } catch (err) {
        failed.push({ id: offering._id, code: offering.course?.courseCode || 'Offering', message: err.message });
      }
      setBulk((prev) => ({ ...prev, done: prev.done + 1 }));
    }
    const verb = bulkTo === 'Published' ? 'published' : 'unpublished';
    setBulk({ running: false, done: 0, result: failed.length ? { verb, changed, failed } : null });
    setBulkTo(null);
    setReloadKey((k) => k + 1);
    if (failed.length === 0) {
      setSelecting(false);
      setPicked(new Set());
      setBulkToast(`${changed} ${changed === 1 ? 'offering was' : 'offerings were'} ${verb}.`);
    } else {
          // Keep only the refused ones ticked, so the Administrator can see them and try again after fixing the cause.
         setPicked(new Set(failed.map((f) => f.id)));
         if (changed > 0) {
           setBulkToast(
             `${changed} ${changed === 1 ? 'offering was' : 'offerings were'} ${verb}. ${failed.length} ${failed.length === 1 ? 'was' : 'were'} refused: see the list.`
           );
         }
    }
  };

  const columns = selecting
    ? [
        {
          key: 'pick',
          header: (
            <Checkbox checked={allShownPicked} onChange={toggleShown} disabled={shown.length === 0} aria-label="Tick every offering shown" />
          ),
          width: '56px',
          render: (o) => (
            <Checkbox checked={picked.has(o._id)} onChange={() => togglePick(o._id)} aria-label={`Tick ${o.course?.courseCode || 'offering'}`} />
          )
        },
        ...TABLE_COLUMNS
      ]
    : TABLE_COLUMNS;

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS']}
      tip={
        selecting
          ? 'Tick the offerings, then publish or unpublish them. Only published offerings can be scheduled.'
          : 'Pick a term, then open an offering to see all its lecture, tutorial and lab slots.'
      }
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
          <>
            <Link className="btn" to={termId ? `/admin/offerings/copy?term=${termId}` : '/admin/offerings/copy'}>
              <i className="ic ic-file" aria-hidden="true" />
              Copy from a previous term
            </Link>
            <Link className="btn pri" to={termId ? `/admin/offerings/new?term=${termId}` : '/admin/offerings/new'}>
              <i className="ic ic-plus" aria-hidden="true" />
              New offering
            </Link>
          </>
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
          <>
            <span className="mut offerings-count" aria-live="polite">
              {isLoading ? 'Loading…' : loadFailed ? 'Not loaded' : `${shown.length} ${shown.length === 1 ? 'offering' : 'offerings'}`}
              {hasFilters && !isLoading && !loadFailed && ` (of ${offerings.length})`}
              {selecting && ` · ${picked.size} ticked`}
            </span>
            <span className="sp" />
            {selecting ? (
              <div className="row wrap offerings-bulk">
                <button type="button" className="btn" onClick={stopSelecting}>
                  Cancel
                </button>
                <button type="button" className="btn" onClick={() => setBulkTo('Unpublished')} disabled={toChange('Unpublished').length === 0}>
                  <i className="ic ic-lock" aria-hidden="true" />
                  Unpublish ({toChange('Unpublished').length})
                </button>
                <button type="button" className="btn pri" onClick={() => setBulkTo('Published')} disabled={toChange('Published').length === 0}>
                  <i className="ic ic-check" aria-hidden="true" />
                  Publish ({toChange('Published').length})
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setBulk({ running: false, done: 0, result: null });
                  setSelecting(true);
                }}
                disabled={loadFailed || isLoading || offerings.length === 0}
              >
                <i className="ic ic-check" aria-hidden="true" />
                Publish or unpublish
              </button>
            )}
          </>
        }
      >
        {bulk.result && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">
                {bulk.result.changed} {bulk.result.verb}, {bulk.result.failed.length} refused
              </b>
              {bulk.result.failed.map((f) => (
                <span key={f.id}>
                  <b>{f.code}</b>: {f.message}
                </span>
              ))}
              <span>The refused offerings were not changed and are still ticked.</span>
            </div>
          </div>
        )}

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
            columns={columns}
            rows={shown}
            getRowKey={(o) => o._id}
            onRowClick={selecting ? undefined : openOffering}
            onRowPick={selecting ? (o) => togglePick(o._id) : undefined}
            isRowSelected={selecting ? (o) => picked.has(o._id) : undefined}            
            getRowLabel={(o) => `Open ${o.course?.courseCode || 'offering'} details`}
            sort={sort}
            onSort={toggleSort}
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

      {bulkTo && (
        <Modal
          title={bulkTo === 'Published' ? 'Publish offerings?' : 'Unpublish offerings?'}
          icon="warn"
          onClose={() => setBulkTo(null)}
          busy={bulk.running}
        >
          <dl className="dl">
            <dt>Term</dt>
            <dd>{termLabel(currentTerm)}</dd>
            <dt>{bulkTo === 'Published' ? 'To publish' : 'To unpublish'}</dt>
            <dd>{toChange(bulkTo).map((o) => o.course?.courseCode || 'Offering').join(', ')}</dd>
          </dl>
          {pickedOfferings.length > toChange(bulkTo).length && (
            <p className="mut">
              {pickedOfferings.length - toChange(bulkTo).length} ticked {pickedOfferings.length - toChange(bulkTo).length === 1 ? 'offering is' : 'offerings are'}{' '}
              already {bulkTo.toLowerCase()} and {pickedOfferings.length - toChange(bulkTo).length === 1 ? 'stays' : 'stay'} as {pickedOfferings.length - toChange(bulkTo).length === 1 ? 'it is' : 'they are'}.
            </p>
          )}
          <div className={`alert ${bulkTo === 'Published' ? 'info' : 'warn'}`}>
            <i className={`ic ic-${bulkTo === 'Published' ? 'check' : 'warn'} lg`} aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>{PUBLICATION_EFFECT[bulkTo].replace(/^It /, 'Each one ')}</span>
            </div>
          </div>
          <div className="row wrap offerings-bulk" style={{ width: '100%' }}>
            <button type="button" className="btn" onClick={() => setBulkTo(null)} disabled={bulk.running} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={runBulk} disabled={bulk.running}>
              <i className={`ic ic-${bulkTo === 'Published' ? 'check' : 'lock'}`} aria-hidden="true" />
              {bulk.running
                ? `Saving ${Math.min(bulk.done + 1, toChange(bulkTo).length)} of ${toChange(bulkTo).length}…`
                : `${bulkTo === 'Published' ? 'Publish' : 'Unpublish'} ${toChange(bulkTo).length} ${toChange(bulkTo).length === 1 ? 'offering' : 'offerings'}`}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast || bulkToast} onClose={toast ? closeToast : () => setBulkToast('')} />
    </Shell>
  );
}