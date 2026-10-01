import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import './OfferingsPage.css';

// Within one year GUC terms run Spring, then Summer, then Winter (Winter 2026 starts in Sep 2026).
const SEASON_ORDER = { Spring: 0, Summer: 1, Winter: 2 };
const DAY_ORDER = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const SLOT_TYPES = ['Lecture', 'Tutorial', 'Lab'];
// Slot type -> chip colour and short tag (THEME.md 7.13: lecture blue, tutorial amber, lab green).
const SLOT_STYLE = {
  Lecture: { chip: 'blue', tag: 'LEC' },
  Tutorial: { chip: 'amber', tag: 'TUT' },
  Lab: { chip: 'green', tag: 'LAB' }
};

const EMPTY_FILTERS = { search: '', status: '', major: '' };

const termLabel = (term) => (term ? `${term.season} ${term.year}` : '—');

// Newest term first: Winter 2026, Summer 2026, Spring 2026, Winter 2025.
function sortTerms(terms) {
  return [...terms].sort((a, b) => b.year - a.year || SEASON_ORDER[b.season] - SEASON_ORDER[a.season]);
}

// The term to open by default: the latest term whose termStart has passed, else the newest.
// Same rule as getCurrentTerm() in server/services/WorkflowStatusService.js. Picking the newest alone
// would open a future term (e.g. Winter 2027) that has no offerings yet.
function defaultTerm(sortedTerms, now = new Date()) {
  const started = sortedTerms
    .filter((t) => t.termStart && new Date(t.termStart) <= now)
    .sort((a, b) => new Date(b.termStart) - new Date(a.termStart));
  return started[0] || sortedTerms[0] || null;
}

function sortSlots(slots = []) {
  return [...slots].sort(
    (a, b) =>
      SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type) ||
      (a.groupNumber ?? 0) - (b.groupNumber ?? 0) ||
      DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) ||
      String(a.startTime).localeCompare(String(b.startTime))
  );
}

// "2 LEC · 6 TUT · 4 LAB"
function slotSummary(slots = []) {
  const parts = SLOT_TYPES.map((type) => {
    const count = slots.filter((slot) => slot.type === type).length;
    return count ? `${count} ${SLOT_STYLE[type].tag}` : null;
  }).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No slots';
}

// The system-calculated remaining capacity (req 22); falls back to max - assigned if the API leaves it out.
function slotLeft(slot) {
  return slot.remainingCapacity ?? (slot.maxCapacity ?? 0) - (slot.assignedCount ?? 0);
}

// Seats left per slot type, e.g. "LEC 0 · TUT 5 · LAB 3". Types are kept apart because a student
// needs a seat in each, so a full lecture must not be hidden by free tutorial seats.
function seatsLeftByType(slots = []) {
  const parts = SLOT_TYPES.filter((type) => slots.some((slot) => slot.type === type)).map((type) => {
    const left = slots.filter((slot) => slot.type === type).reduce((sum, slot) => sum + slotLeft(slot), 0);
    return `${SLOT_STYLE[type].tag} ${left}`;
  });
  return parts.length ? parts.join(' · ') : '—';
}

function statusChip(status) {
  return status === 'Published' ? 'chip green' : 'chip blue';
}

function groupLabel(group) {
  return `${group.major || 'Any major'} · S${group.semester ?? '?'}`;
}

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

const SLOT_COLUMNS = [
  {
    key: 'type',
    header: 'Type',
    width: '96px',
    render: (s) => <span className={`chip plain ${SLOT_STYLE[s.type]?.chip || ''}`}>{SLOT_STYLE[s.type]?.tag || s.type}</span>
  },
  { key: 'group', header: 'Group', width: '72px', render: (s) => s.groupNumber ?? '—' },
  { key: 'day', header: 'Day', width: 'minmax(0,1fr)', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '128px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'room', header: 'Room', width: 'minmax(0,0.8fr)', render: (s) => s.room || '—' },
  {
    key: 'seats',
    header: 'Seats taken',
    width: 'minmax(0,1.2fr)',
    render: (s) => <SeatBar assigned={s.assignedCount ?? 0} max={s.maxCapacity ?? 0} />
  },
  { key: 'left', header: 'Left', width: '72px', render: (s) => slotLeft(s) }
];

function SeatBar({ assigned, max }) {
  const percent = max > 0 ? Math.min(100, Math.round((assigned / max) * 100)) : 0;
  // Amber once a slot is 80% full, red when it is full (THEME.md 7.12 .bar.w / .bar.d).
  const tone = percent >= 100 ? 'd' : percent >= 80 ? 'w' : '';
  return (
    <span className="col offerings-seats">
      <span className={`bar ${tone}`.trim()} role="img" aria-label={`${assigned} of ${max} seats taken`}>
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="sub">
        {assigned} / {max}
      </span>
    </span>
  );
}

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

// Admin "Offerings" page. req 23: list a term's course offerings and open one to see all its slots.
export default function OfferingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const termId = searchParams.get('term') || '';
  const selectedId = searchParams.get('offering') || '';

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [list, setList] = useState({ status: 'idle', data: [], error: '' });
  const [detail, setDetail] = useState({ status: 'idle', data: null, error: '' });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);
  const detailRef = useRef(null);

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

  // The opened offering with all its slots.
  useEffect(() => {
    if (!selectedId) {
      setDetail({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '' });
    offeringsApi
      .detail(selectedId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetail({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [selectedId, reloadKey]);

  useEffect(() => {
    if (selectedId && detailRef.current) detailRef.current.focus();
  }, [selectedId, detail.status]);

  const setFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));
  const clearFilters = () => setFilters(EMPTY_FILTERS);
  const chooseTerm = (id) => {
    setFilters(EMPTY_FILTERS);
    setSearchParams(id ? { term: id } : {});
  };
  const openOffering = (id) => setSearchParams({ term: termId, offering: id });
  const closeOffering = () => setSearchParams({ term: termId });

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
      <PageHead title="Course offerings" subtitle="The courses taught in each term, with their slots and seats." />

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

      <div className="offerings-layout">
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
              onRowClick={(o) => openOffering(o._id)}
              getRowLabel={(o) => `Open ${o.course?.courseCode || 'offering'} details`}
              selectedKey={selectedId}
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

        {selectedId && (
          <section ref={detailRef} tabIndex={-1} className="win offerings-detail" aria-labelledby="offering-detail-title">
            <div className="win-t">
              <span className="t" id="offering-detail-title">
                <i className="ic ic-book" aria-hidden="true" />
                Offering details
              </span>
              <button type="button" className="btn sm" onClick={closeOffering} aria-label="Close offering details">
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
              {detail.status === 'error' && <ErrorAlert title="Could not open this offering" message={detail.error} />}
              {detail.status === 'ready' && <OfferingDetail offering={detail.data} />}
            </div>
          </section>
        )}
      </div>
    </Shell>
  );
}

function OfferingDetail({ offering }) {
  const slots = sortSlots(offering.slots);
  const groups = offering.eligibleGroups || [];

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 12 }}>
        <h2 className="h2">{offering.course?.courseCode || 'Course'}</h2>
        <span className={statusChip(offering.publicationStatus)}>{offering.publicationStatus || 'Unpublished'}</span>
      </div>

      <dl className="dl">
        <dt>Course</dt>
        <dd>{offering.course?.courseName || '—'}</dd>
        <dt>Term</dt>
        <dd>{termLabel(offering.academicTerm)}</dd>
        <dt>Credit hours</dt>
        <dd>{offering.course?.creditHours != null ? `${offering.course.creditHours} credit hours` : '—'}</dd>
        <dt>Instructors</dt>
        <dd>{offering.instructors?.length ? offering.instructors.join(', ') : 'Not set'}</dd>
        <dt>Eligible groups</dt>
        <dd>
          {groups.length ? (
            <span className="row wrap" style={{ gap: 8 }}>
              {groups.map((group) => (
                <span key={`${group.major}-${group.semester}`} className="tag">
                  {groupLabel(group)}
                </span>
              ))}
            </span>
          ) : (
            'Open to all groups'
          )}
        </dd>
        <dt>Seats left</dt>
        <dd>{seatsLeftByType(slots)}</dd>
      </dl>

      <div className="row wrap" aria-label="Slot type legend" style={{ gap: 8 }}>
        <span className="chip blue">LEC · Lecture</span>
        <span className="chip amber">TUT · Tutorial</span>
        <span className="chip green">LAB · Lab session</span>
      </div>

      <DataTable
        label={`Slots of ${offering.course?.courseCode || 'this offering'}`}
        className="offerings-table"
        columns={SLOT_COLUMNS}
        rows={slots}
        getRowKey={(slot) => slot._id}
        emptyTitle="No slots"
        emptyMessage="This offering has no lecture, tutorial or lab slots yet."
      />
    </div>
  );
}
