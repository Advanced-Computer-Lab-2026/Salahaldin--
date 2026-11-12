import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import DataTable from '../ui/DataTable.jsx';
import Field from '../ui/Field.jsx';
import { dateCell, statusCell, studentCell } from './requestCells.jsx';
import { slotChangeReviewApi } from '../../services/requestsApi.js';
import { SLOT_STYLE } from '../../utils/offerings.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatTime } from '../../utils/formatDate.js';
import './ReviewList.css';

/*
 * req 43: the list of advising-student slot-change requests, for the Advisor (their assigned students, on
 * Plans & requests) and the Coordinator (every advising student, in the Requests inbox). Newest first.
 * req 44: search by student ID, student name or course code. The search lives in the URL (?search=), so a reload or
 * Back shows the same results, and the server does the searching (GET /api/slotChangeRequests?search=).
 * Filters (req 45) and opening a request (req 46) are separate requirements.
 *
 * <SlotChangeRequestsList showAdvisor emptyText="..." onLoaded={(requests) => ...} />
 *   showAdvisor  adds the student's advisor column (the Coordinator sees every advisor's students)
 *   onLoaded     optional, gets the requests after every load (for counts elsewhere on the page)
 */

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const SEARCH_DELAY = 300;

// Newest first on the page, whatever order the server sends; requests without a date go last.
const time = (r) => {
  const t = Date.parse(r?.submittedAt);
  return Number.isNaN(t) ? -Infinity : t;
};
const newestFirst = (rows) => [...rows].sort((a, b) => time(b) - time(a));

// 501 (stub) or 404 (no route): the server part of this list is not on this server yet.
const notBuiltYet = (err) => err?.status === 501 || err?.status === 404;

function courseSlotCell(r) {
  if (!r.course) return <span className="mut">Course not found</span>;
  const slot = r.currentSlot;
  const where = slot?.day ? `${slot.day} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}` : 'Slot no longer offered';
  return (
    <>
      <b style={{ fontWeight: 400 }}>{r.course.courseCode}</b>
      <span className="sub">{r.course.courseName}</span>
      {slot && (
        <span className="sub">
          <span className={`chip ${SLOT_STYLE[slot.type]?.chip || ''}`.trim()}>
            {slot.type}
            {slot.groupNumber != null ? ` ${slot.groupNumber}` : ''}
          </span>{' '}
          {where}
        </span>
      )}
    </>
  );
}

function noteCell(note) {
  if (!note) return <span className="mut">No note</span>;
  return (
    <span className="review-reason" title={note}>
      {note}
    </span>
  );
}

export default function SlotChangeRequestsList({ showAdvisor = false, emptyText, onLoaded }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = (searchParams.get('search') || '').trim();
  const [searchText, setSearchText] = useState(search);
  const [view, setView] = useState({ status: 'loading', rows: [], total: 0, error: '', loadedAt: null });
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    slotChangeReviewApi
      .list(search ? { search } : {}, { signal: controller.signal })
      .then((data) => {
        const rows = newestFirst(Array.isArray(data?.requests) ? data.requests : []);
        setView({ status: 'ready', rows, total: Number.isFinite(data?.total) ? data.total : rows.length, error: '', loadedAt: new Date() });
        onLoaded?.(rows);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: notBuiltYet(err) ? 'unavailable' : 'error', rows: [], total: 0, error: err.message, loadedAt: null });
      });
    return () => controller.abort();
  }, [loadKey, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSearch = useCallback(
    (value) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set('search', value);
          else next.delete('search');
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );

  // Search a moment after the last key press, not on every letter.
  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => setSearch(typed), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setSearch]);

  // Keep the box in step when the URL changes from outside (Back, Clear search).
  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  const clearSearch = () => {
    setSearchText('');
    setSearch('');
  };
  // Enter searches straight away; Esc clears.
  const searchNow = (event) => {
    event.preventDefault();
    setSearch(searchText.trim());
  };
  const onSearchKey = (event) => {
    if (event.key !== 'Escape' || (!searchText && !search)) return;
    event.preventDefault();
    clearSearch();
  };

  const columns = [
    { key: 'student', header: 'Student', width: 'minmax(0, 1fr)', render: (r) => studentCell(r.student) },
    { key: 'course', header: 'Course and slot', width: 'minmax(0, 1.4fr)', render: courseSlotCell },
    { key: 'note', header: 'Student note', width: 'minmax(0, 1.3fr)', render: (r) => noteCell(r.preferenceNote) },
    ...(showAdvisor
      ? [
          {
            key: 'advisor',
            header: 'Advisor',
            width: 'minmax(0, 1.1fr)',
            render: (r) => r.advisor?.fullName || <span className="mut">Unknown advisor</span>
          }
        ]
      : []),
    { key: 'term', header: 'Term', width: '130px', render: (r) => r.academicTerm?.label || '—' },
    { key: 'submitted', header: 'Submitted', width: '150px', render: (r) => dateCell(r.submittedAt) },
    { key: 'status', header: 'Status', width: '130px', render: (r) => statusCell(r.status) }
  ];

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const busy = view.status === 'loading' || view.status === 'refreshing';
  const counts = STATUSES.map((s) => [s, view.rows.filter((r) => r.status === s).length]).filter(([, n]) => n > 0);
  const retry = () => setLoadKey((k) => k + 1);

  const footer = (
    <>
      <span aria-live="polite">
        {busy
          ? 'Loading…'
          : search && ready
            ? `Showing ${view.rows.length} of ${plural(view.total, 'request', 'requests')}`
            : `Showing ${plural(view.rows.length, 'request', 'requests')}`}
      </span>
      <span className="sp" />
      {ready && view.rows.length > 0 && <span className="mut">Newest first</span>}
      {view.loadedAt && <span className="mut">Updated {formatTime(view.loadedAt)}</span>}
      <button type="button" className="btn sm" onClick={retry} disabled={busy}>
        <i className="ic ic-clock" aria-hidden="true" />
        Refresh
      </button>
    </>
  );

  const nothingAtAll = ready && view.total === 0;

  return (
    <div className="col review-list">
      <Window title="Search" icon="search">
        <form className="row wrap" role="search" aria-label="Search slot-change requests" onSubmit={searchNow}>
          <Field
            id="slot-change-search"
            label="Search"
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Student ID (52-10303), student name or course code (CSEN 501)"
            help="Results update as you type. Enter searches now, Esc clears."
            autoComplete="off"
            className="review-search"
          />
          <button
            type="button"
            className="btn"
            style={{ alignSelf: 'flex-start', marginTop: 22 }}
            onClick={clearSearch}
            disabled={!search && !searchText}
          >
            <i className="ic ic-x" aria-hidden="true" />
            Clear search
          </button>
        </form>
      </Window>

      <Window title="SLOT_CHANGE_REQUESTS.DB" icon="list" bodyClassName={null} footer={footer}>
        {view.status === 'loading' && (
          <div className="win-b col review-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        )}

        {view.status === 'unavailable' && (
          <div className="win-b col review-state">
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">This list is not available yet</b>
                <span>The server can't list slot-change requests yet. The requests appear here as soon as it can.</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={retry}>
                <i className="ic ic-clock" aria-hidden="true" />
                Check again
              </button>
            </div>
          </div>
        )}

        {view.status === 'error' && (
          <div className="win-b col review-state">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Could not load the slot-change requests</b>
                <span>{view.error}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn pri" onClick={retry}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        )}

        {ready && (
          <>
            {search && (
              <div className="row wrap review-active" aria-label="Active search">
                <span className="lbl">Active:</span>
                <span className="chip blue plain">Search: {search}</span>
              </div>
            )}
            {!search && counts.length > 0 && (
              <div className="row wrap review-active" aria-label="Requests by status">
                {counts.map(([status, n]) => (
                  <span key={status} className={`${statusChipClass(status)} plain`}>
                    {n} {status}
                  </span>
                ))}
              </div>
            )}
            <DataTable
              label="Slot-change requests"
              className="review-table"
              columns={columns}
              rows={view.rows}
              getRowKey={(row) => row.id}
              loading={view.status === 'refreshing'}
              emptyTitle={nothingAtAll || !search ? 'No slot-change requests' : 'No matches'}
              emptyMessage={
                nothingAtAll || !search ? (
                  emptyText
                ) : (
                  <>
                    No request matches "{search}". Check the student ID, name or course code.
                    <span className="review-empty-action">
                      <button type="button" className="btn sm" onClick={clearSearch}>
                        <i className="ic ic-x" aria-hidden="true" />
                        Clear search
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
