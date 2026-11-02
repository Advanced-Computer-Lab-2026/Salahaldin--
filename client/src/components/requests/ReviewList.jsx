import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import Field from '../ui/Field.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';
import './ReviewList.css';

/*
 * A searchable, filterable list of requests or plans (THEME.md 7.9, 7.10), used by the Coordinator's
 * Requests inbox (req 65-68, 109, 110-112) and the Advisor's Plans & requests page (req 108, 110).
 * Search and filters live in the URL, so Back from a details page shows the same results.
 * Filtering happens on the server; this component only sends the query.
 *
 * Props:
 *   idPrefix          unique per list, used for field ids
 *   label, title      table label and window title
 *   noun              ['request', 'requests'] for the result count
 *   load(params, { signal }) -> { [rowsKey]: [...], total, filtered }
 *   rowsKey           'requests' or 'plans'
 *   statuses          status filter options
 *   showAdvisorFilter adds the Advisor filter
 *   searchLabel, searchPlaceholder, dateLabel
 *   columns, onOpen(row), getRowLabel(row)
 *   emptyAll          { title, text } when nothing exists at all
 *   reloadKey         change it to load again
 */

const KEYS = ['search', 'status', 'advisor', 'submittedFrom', 'submittedTo'];
const SEARCH_DELAY = 300;

function formatDay(text) {
  const [year, month, day] = text.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[month - 1]} ${year}`;
}

export default function ReviewList({
  idPrefix,
  label,
  title,
  noun,
  load,
  rowsKey,
  statuses,
  showAdvisorFilter = false,
  searchLabel = 'Search',
  searchPlaceholder,
  dateLabel = 'Submitted',
  columns,
  onOpen,
  getRowLabel,
  emptyAll,
  reloadKey = 0
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);
  const hasFilters = KEYS.some((key) => filters[key]);
  const dateError =
    filters.submittedFrom && filters.submittedTo && filters.submittedFrom > filters.submittedTo
      ? `The "from" date must be on or before the "to" date.`
      : '';

  const [view, setView] = useState({ status: 'loading', rows: [], total: 0, error: '' });
  const [retryKey, setRetryKey] = useState(0);
  const [searchText, setSearchText] = useState(filters.search);
  const [advisors, setAdvisors] = useState({ status: showAdvisorFilter ? 'loading' : 'idle', list: [] });

  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    const params = {};
    KEYS.forEach((key) => {
      if (filters[key] && (key !== 'advisor' || showAdvisorFilter)) params[key] = filters[key];
    });
    load(params, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', rows: data?.[rowsKey] || [], total: data?.total ?? 0, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], total: 0, error: err.message });
      });
    return () => controller.abort();
  }, [filters, load, rowsKey, showAdvisorFilter, dateError, reloadKey, retryKey]);

  useEffect(() => {
    if (!showAdvisorFilter) return undefined;
    const controller = new AbortController();
    advisorsApi
      .list({ signal: controller.signal })
      .then((list) => setAdvisors({ status: 'ready', list: Array.isArray(list) ? list : [] }))
      .catch((err) => {
        if (err.name !== 'AbortError') setAdvisors({ status: 'error', list: [] });
      });
    return () => controller.abort();
  }, [showAdvisorFilter]);

  const updateFilter = useCallback(
    (name, value) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set(name, value);
          else next.delete(name);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === filters.search) return undefined;
    const timer = setTimeout(() => updateFilter('search', typed), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, filters.search, updateFilter]);

  // Keep the box in step when the URL changes from outside (Back, Clear filters).
  useEffect(() => {
    setSearchText((typed) => (typed.trim() === filters.search ? typed : filters.search));
  }, [filters.search]);

  const clearFilters = () => {
    setSearchText('');
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        KEYS.forEach((key) => next.delete(key));
        return next;
      },
      { replace: true }
    );
  };

  const advisorName = (id) => advisors.list.find((advisor) => advisor.id === id)?.fullName || 'Selected advisor';
  const chips = [];
  if (filters.search) chips.push(`Search: ${filters.search}`);
  if (filters.status) chips.push(`Status: ${filters.status}`);
  if (showAdvisorFilter && filters.advisor) chips.push(`Advisor: ${advisorName(filters.advisor)}`);
  if (filters.submittedFrom) chips.push(`${dateLabel} from ${formatDay(filters.submittedFrom)}`);
  if (filters.submittedTo) chips.push(`${dateLabel} to ${formatDay(filters.submittedTo)}`);

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const nothingAtAll = ready && view.total === 0;
  const plural = (count) => `${count} ${count === 1 ? noun[0] : noun[1]}`;
  const footer = (
    <>
      <span aria-live="polite">
        {view.status === 'loading' || view.status === 'refreshing'
          ? 'Loading…'
          : ready
            ? `Showing ${view.rows.length} of ${plural(view.total)}`
            : `Showing 0 ${noun[1]}`}
      </span>
      <span className="sp" />
      {ready && view.rows.length > 0 && <span className="mut">Newest first</span>}
    </>
  );

  return (
    <div className="col review-list">
      <Window title="Search and filters" icon="search">
        <form className="col" role="search" aria-label={`Search and filter ${label.toLowerCase()}`} onSubmit={(e) => e.preventDefault()}>
          <div className="row wrap">
            <Field
              id={`${idPrefix}-search`}
              label={searchLabel}
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder={searchPlaceholder}
              autoComplete="off"
              className="review-search"
            />
            <button
              type="button"
              className="btn"
              style={{ alignSelf: 'flex-end' }}
              onClick={clearFilters}
              disabled={!hasFilters && !searchText}
            >
              <i className="ic ic-x" aria-hidden="true" />
              Clear filters
            </button>
          </div>
          <div className="review-filter-grid">
            <Field
              id={`${idPrefix}-status`}
              label="Status"
              as="select"
              value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}
            >
              <option value="">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </Field>
            {showAdvisorFilter && (
              <Field
                id={`${idPrefix}-advisor`}
                label="Advisor"
                as="select"
                value={filters.advisor}
                onChange={(event) => updateFilter('advisor', event.target.value)}
                help={advisors.status === 'error' ? 'The advisor list could not be loaded. Reload the page to try again.' : undefined}
              >
                <option value="">All advisors</option>
                {filters.advisor && !advisors.list.some((advisor) => advisor.id === filters.advisor) && (
                  <option value={filters.advisor}>Selected advisor</option>
                )}
                {advisors.list.map((advisor) => (
                  <option key={advisor.id} value={advisor.id}>
                    {advisor.fullName}
                    {advisor.inAdvisingSystem === false ? ' (removed)' : ''}
                  </option>
                ))}
              </Field>
            )}
            <Field
              id={`${idPrefix}-from`}
              label={`${dateLabel} from`}
              type="date"
              value={filters.submittedFrom}
              max={filters.submittedTo || undefined}
              onChange={(event) => updateFilter('submittedFrom', event.target.value)}
              error={dateError}
            />
            <Field
              id={`${idPrefix}-to`}
              label={`${dateLabel} to`}
              type="date"
              value={filters.submittedTo}
              min={filters.submittedFrom || undefined}
              onChange={(event) => updateFilter('submittedTo', event.target.value)}
            />
          </div>
        </form>
      </Window>

      <Window title={title} icon="list" bodyClassName={null} footer={footer}>
        {view.status === 'loading' && (
          <div className="win-b col review-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        )}

        {view.status === 'error' && (
          <div className="win-b col review-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load the list</b>
                <span>{view.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
              {hasFilters && (
                <button type="button" className="btn" onClick={clearFilters}>
                  <i className="ic ic-x" aria-hidden="true" />
                  Clear filters
                </button>
              )}
            </div>
          </div>
        )}

        {dateError && (
          <div className="win-b">
            <div className="alert warn" role="status">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{dateError} Fix the dates to see results.</span>
            </div>
          </div>
        )}

        {ready && !dateError && (
          <>
            {chips.length > 0 && (
              <div className="row wrap review-active" aria-label="Active filters">
                <span className="lbl">Active:</span>
                {chips.map((chip) => (
                  <span key={chip} className="chip blue plain">
                    {chip}
                  </span>
                ))}
              </div>
            )}
            <DataTable
              label={label}
              className="review-table"
              columns={columns}
              rows={view.rows}
              getRowKey={(row) => row.id}
              onRowClick={onOpen}
              getRowLabel={getRowLabel}
              loading={view.status === 'refreshing'}
              emptyTitle={nothingAtAll ? emptyAll.title : 'No matches'}
              emptyMessage={
                nothingAtAll ? (
                  emptyAll.text
                ) : (
                  <>
                    Nothing matches this search and these filters. Try clearing a filter or checking the spelling.
                    <span className="review-empty-action">
                      <button type="button" className="btn sm" onClick={clearFilters}>
                        <i className="ic ic-x" aria-hidden="true" />
                        Clear filters
                      </button>
                    </span>
                  </>
                )
              }
            />
          </>
        )}
      </Window>
    </div>
  );
}
