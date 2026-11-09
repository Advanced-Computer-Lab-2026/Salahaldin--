import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import Field from '../ui/Field.jsx';
import { advisorsApi } from '../../services/advisorsApi.js';
import { formatTime } from '../../utils/formatDate.js';
import './ReviewList.css';

/*
 * A searchable, filterable list of requests (THEME.md 7.9, 7.10), used by the Coordinator's Requests inbox
 * (req 65 list, 66 search, 67 filter, 68 open a request from the results). The search and filters live in the URL (?search=&status=&advisor=
 * &submittedFrom=&submittedTo=), so a reload or Back shows the same results.
 * Searching and filtering happen on the server; this component only sends the query.
 *
 * Props:
 *   idPrefix          unique per list, used for field ids
 *   label, title      table label and window title
 *   noun              ['request', 'requests'] for the result count
 *   load(params, { signal }) -> { [rowsKey]: [...], total, filtered }
 *   rowsKey           'requests'
 *   statuses          the status filter's options
 *   showAdvisorFilter adds the Advisor filter
 *   searchLabel, searchPlaceholder, dateLabel
 *   columns, onOpen(row), getRowLabel(row)   the whole row opens the request's details (req 68)
 *   emptyAll          { title, text } when nothing exists at all
 *   onRefresh()       optional, called when the Coordinator presses Refresh (the list itself reloads too)
 */

const KEYS = ['search', 'status', 'advisor', 'submittedFrom', 'submittedTo'];
const SEARCH_DELAY = 300;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-09-22" -> "22 Sep 2026", for the active-filter chips.
function formatDay(text) {
  const [year, month, day] = text.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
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
  onRefresh
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(KEYS.map((key) => [key, searchParams.get(key) || ''])), [searchParams]);
  const search = filters.search;
  const hasFilters = KEYS.some((key) => filters[key]);
  const dateError =
    filters.submittedFrom && filters.submittedTo && filters.submittedFrom > filters.submittedTo
      ? 'The "from" date must be on or before the "to" date.'
      : '';

  const [view, setView] = useState({ status: 'loading', rows: [], total: 0, error: '', loadedAt: null });
  const [retryKey, setRetryKey] = useState(0);
  const [searchText, setSearchText] = useState(search);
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
      .then((data) =>
        setView({ status: 'ready', rows: data?.[rowsKey] || [], total: data?.total ?? 0, error: '', loadedAt: new Date() })
      )
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', rows: [], total: 0, error: err.message, loadedAt: null });
      });
    return () => controller.abort();
  }, [filters, load, rowsKey, showAdvisorFilter, dateError, retryKey]);

  // The Advisor filter lists every advisor, including ones no longer in the advising system,
  // because their old requests are still in the list.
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

  // One URL update for any number of keys, so two changes in a row never overwrite each other.
  const setParams = useCallback(
    (changes) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          Object.entries(changes).forEach(([key, value]) => {
            if (value) next.set(key, value);
            else next.delete(key);
          });
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Search a moment after the last key press, not on every letter.
  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setParams({ search: typed }), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setParams]);

  // Keep the box in step when the URL changes from outside (Back, Clear search, Clear filters).
  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  // Load the list again, for requests sent since the page opened.
  const refresh = () => {
    setRetryKey((key) => key + 1);
    onRefresh?.();
  };

  const clearSearch = () => {
    setSearchText('');
    setParams({ search: '' });
  };

  const clearFilters = () => {
    setSearchText('');
    setParams(Object.fromEntries(KEYS.map((key) => [key, ''])));
  };

  // Enter searches straight away instead of waiting for the typing pause.
  const searchNow = (event) => {
    event.preventDefault();
    setParams({ search: searchText.trim() });
  };

  // Escape empties the box and searches again at once.
  const onSearchKey = (event) => {
    if (event.key !== 'Escape' || (!searchText && !search)) return;
    event.preventDefault();
    clearSearch();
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
        {dateError
          ? 'No results until the dates are fixed'
          : view.status === 'loading' || view.status === 'refreshing'
            ? 'Loading…'
            : ready
              ? `Showing ${view.rows.length} of ${plural(view.total)}`
              : `Showing 0 ${noun[1]}`}
      </span>
      <span className="sp" />
      {!dateError && ready && view.rows.length > 0 && <span className="mut">Newest first</span>}
      {!dateError && view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
      <button
        type="button"
        className="btn sm"
        onClick={refresh}
        disabled={Boolean(dateError) || view.status === 'loading' || view.status === 'refreshing'}
      >
        <i className="ic ic-clock" aria-hidden="true" />
        Refresh
      </button>
    </>
  );

  return (
    <div className="col review-list">
      <Window title="Search and filters" icon="search">
        <form className="col" role="search" aria-label={`Search and filter ${label.toLowerCase()}`} onSubmit={searchNow}>
          <div className="row wrap">
            <Field
              id={`${idPrefix}-search`}
              label={searchLabel}
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={onSearchKey}
              placeholder={searchPlaceholder}
              help="Results update as you type. Enter searches now, Esc clears."
              autoComplete="off"
              className="review-search"
            />
            <button
              type="button"
              className="btn"
              style={{ alignSelf: 'flex-start', marginTop: 22 }}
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
              onChange={(event) => setParams({ status: event.target.value })}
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
                onChange={(event) => setParams({ advisor: event.target.value })}
                help={advisors.status === 'error' ? 'The advisor list could not be loaded. Reload the page to try again.' : undefined}
              >
                <option value="">All advisors</option>
                {filters.advisor && !advisors.list.some((advisor) => advisor.id === filters.advisor) && (
                  <option value={filters.advisor}>Selected advisor</option>
                )}
                {advisors.list.map((advisor) => (
                  <option key={advisor.id} value={advisor.id}>
                    {advisor.fullName}
                    {advisor.inAdvisingSystem === false ? ' (not in advising)' : ''}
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
              onChange={(event) => setParams({ submittedFrom: event.target.value })}
              error={dateError}
            />
            <Field
              id={`${idPrefix}-to`}
              label={`${dateLabel} to`}
              type="date"
              value={filters.submittedTo}
              min={filters.submittedFrom || undefined}
              onChange={(event) => setParams({ submittedTo: event.target.value })}
            />
          </div>
        </form>
      </Window>

      <Window title={title} icon="list" bodyClassName={null} footer={footer}>
        {view.status === 'loading' && !dateError && (
          <div className="win-b col review-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        )}

        {view.status === 'error' && !dateError && (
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
              <div className="row wrap review-active" aria-label="Active search and filters">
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
