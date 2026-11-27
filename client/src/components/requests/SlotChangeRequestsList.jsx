import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SortTable from '../s3/SortTable.jsx';
import DefsToolbar from '../s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../ui/ListPager.jsx';
import { Empty } from '../paper/NextBox.jsx';
import { slotChangeReviewApi } from '../../services/requestsApi.js';
import { errorText } from '../../utils/cleanMessage.js';
import { formatDate, formatTime } from '../../utils/formatDate.js';
import { dayMonth } from '../../utils/swap.js';
import { slotName, slotWhen } from '../../utils/slotChange.js';
import './SlotChangeRequestsList.css';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
const TONE = { Pending: 'amber', Approved: 'green', Rejected: 'red', Withdrawn: 'plain' };
const NO_ADVISOR = 'none';
const SEARCH_DELAY = 300;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const time = (r) => {
  const t = Date.parse(r?.submittedAt);
  return Number.isNaN(t) ? -Infinity : t;
};
const newestFirst = (rows) => [...rows].sort((a, b) => time(b) - time(a));

const compact = (text) =>
  String(text || '')
    .replace(/[\s-]+/g, '')
    .toLowerCase();
const matches = (r, search) => [r.student?.studentId, r.student?.fullName, r.course?.courseCode].some((value) => compact(value).includes(search));

const cairoDay = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);
};
const advisorKey = (r) => (r.advisor?.id || r.advisor?._id ? String(r.advisor.id || r.advisor._id) : NO_ADVISOR);
const dayLabel = (iso) => formatDate(`${iso}T12:00:00Z`).replace(/\s\d{4}$/, '');

function outcome(r) {
  if (r.status !== 'Approved') return '';
  const to = r.response?.replacementSlot;
  return to ? `Moved to ${slotName(to)}` : '';
}

export default function SlotChangeRequestsList({ showAdvisor = false, emptyText, onLoaded }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = (searchParams.get('search') || '').trim();
  const [searchText, setSearchText] = useState(search);
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    slotChangeReviewApi
      .list({ signal: controller.signal })
      .then((data) => {
        const rows = newestFirst(Array.isArray(data?.requests) ? data.requests : []);
        setView({ status: 'ready', rows, error: '' });
        onLoaded?.(rows);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: 'error', rows: [], error: errorText(err) });
      });
    return () => controller.abort();
  }, [loadKey]);

  const advisors = useMemo(() => {
    const seen = new Map();
    view.rows.forEach((r) => {
      const key = advisorKey(r);
      if (key !== NO_ADVISOR && !seen.has(key)) seen.set(key, r.advisor.fullName || 'Unknown advisor');
    });
    const list = [...seen.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return view.rows.some((r) => advisorKey(r) === NO_ADVISOR) ? [...list, { value: NO_ADVISOR, label: 'No advisor' }] : list;
  }, [view.rows]);
  const courses = useMemo(() => [...new Set(view.rows.map((r) => r.course?.courseCode).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [view.rows]);

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const rawStatus = searchParams.get('status') || '';
  const status = STATUSES.includes(rawStatus) ? rawStatus : '';
  const rawAdvisor = showAdvisor ? searchParams.get('advisor') || '' : '';
  const advisor = rawAdvisor && (!ready || advisors.some((a) => a.value === rawAdvisor)) ? rawAdvisor : '';
  const rawCourse = searchParams.get('course') || '';
  const course = rawCourse && (!ready || courses.includes(rawCourse)) ? rawCourse : '';
  const from = ISO_DAY.test(searchParams.get('from') || '') ? searchParams.get('from') : '';
  const to = ISO_DAY.test(searchParams.get('to') || '') ? searchParams.get('to') : '';
  const reversed = Boolean(from && to && from > to);

  const [sort, setSort] = useState({ sortBy: 'submitted', sortDir: 'desc' });
  const changeSort = (key) =>
    setSort((cur) =>
      cur.sortBy === key ? { sortBy: key, sortDir: cur.sortDir === 'asc' ? 'desc' : 'asc' } : { sortBy: key, sortDir: key === 'submitted' ? 'desc' : 'asc' }
    );
  const filtered = useMemo(() => {
    const wanted = compact(search);
    return view.rows.filter((r) => {
      if (wanted && !matches(r, wanted)) return false;
      if (advisor && advisorKey(r) !== advisor) return false;
      if (course && r.course?.courseCode !== course) return false;
      if (!reversed && (from || to)) {
        const day = cairoDay(r.submittedAt);
        if (!day || (from && day < from) || (to && day > to)) return false;
      }
      return true;
    });
  }, [view.rows, search, advisor, course, from, to, reversed]);
  const shown = useMemo(() => {
    const pick = {
      student: (r) => (r.student?.fullName || '').toLowerCase(),
      course: (r) => `${r.course?.courseCode || ''} ${r.currentSlot?.type || ''}`,
      note: (r) => String(r.preferenceNote || '').toLowerCase(),
      advisor: (r) => (r.advisor?.fullName || '').toLowerCase(),
      submitted: (r) => time(r),
      status: (r) => STATUSES.indexOf(r.status)
    }[sort.sortBy];
    const factor = sort.sortDir === 'asc' ? 1 : -1;
    return filtered.filter((r) => !status || r.status === status).sort((a, b) => (pick(a) > pick(b) ? factor : pick(a) < pick(b) ? -factor : 0));
  }, [filtered, status, sort]);
  const { pageRows, pager } = usePagedRows(shown, { id: 'slotChanges', resetKey: JSON.stringify([search, status, advisor, course, from, to, sort]) });

  const setParams = useCallback(
    (changes) =>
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
      ),
    [setSearchParams]
  );

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search && typed === searchText) return undefined;
    const timer = setTimeout(() => {
      if (typed !== search) setParams({ search: typed });
      if (!typed) setSearchText('');
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchText, search, setParams]);

  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  const clearAll = () => {
    setSearchText('');
    setParams({ search: '', status: '', advisor: '', course: '', from: '', to: '' });
  };
  const retry = () => setLoadKey((k) => k + 1);
  const pendingCount = view.rows.filter((r) => r.status === 'Pending').length;

  return (
    <section className="win scr-win s3" aria-label="Slot-change requests">
      {view.status === 'loading' && (
        <div className="win-b" role="status">
          <p className="px">
            Loading
            <span className="cur" />
          </p>
        </div>
      )}

      {view.status === 'error' && (
        <div className="win-b col scr-err">
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col scr-err-t">
              <b className="px">Could not load the slot-change requests</b>
              <span>{view.error}</span>
            </div>
          </div>
          <div>
            <button type="button" className="btn" onClick={retry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      )}

      {ready && view.rows.length === 0 && (
        <div className="win-b">
          <Empty>{emptyText || 'No slot-change requests yet.'}</Empty>
        </div>
      )}

      {ready && view.rows.length > 0 && (
        <>
          <DefsToolbar
            search={{
              label: 'Search by student ID, name or course code',
              placeholder: 'Student ID, name or course code',
              value: searchText,
              onChange: setSearchText
            }}
            filters={[
              {
                key: 'status',
                label: 'Status',
                value: status,
                options: STATUSES.map((x) => {
                  const n = filtered.filter((r) => r.status === x).length;
                  return { value: x, label: n > 0 ? `${x} (${n})` : x };
                }),
                chip: () => status,
                onChange: (value) => setParams({ status: value })
              },
              ...(showAdvisor
                ? [{ key: 'advisor', label: 'Advisor', value: advisor, options: advisors, onChange: (value) => setParams({ advisor: value }) }]
                : []),
              {
                key: 'course',
                label: 'Course',
                value: course,
                options: courses.map((c) => ({ value: c, label: c })),
                onChange: (value) => setParams({ course: value })
              },
              { key: 'from', label: 'Submitted from', type: 'date', value: from, chip: () => dayLabel(from), onChange: (value) => setParams({ from: value }) },
              { key: 'to', label: 'Submitted to', type: 'date', value: to, chip: () => dayLabel(to), onChange: (value) => setParams({ to: value }) }
            ]}
            onClearAll={clearAll}
          />
          {reversed && (
            <p className="msg-err scr-date-err" role="alert">
              The from date must be on or before the to date.
            </p>
          )}

          <div className="rescap scr-cap" aria-live="polite">
            <b>{view.status === 'refreshing' ? 'Loading…' : `${shown.length} of ${view.rows.length} ${view.rows.length === 1 ? 'request' : 'requests'}`}</b>
            {pendingCount > 0 && <span className="scr-pend">{pendingCount} pending</span>}
            <span className="sp" />
            <button type="button" className="btn sm" onClick={retry} disabled={view.status === 'refreshing'}>
              <i className="ic ic-clock" aria-hidden="true" />
              Refresh
            </button>
          </div>

          <SortTable
            label="Slot-change requests"
            className="scr-st"
            sort={sort}
            onSort={changeSort}
            rows={pageRows}
            getRowKey={(r) => r.id}
            getRowHref={(r) => encodeURIComponent(r.id)}
            getRowLabel={(r) => `Open the request from ${r.student?.fullName || 'this student'}`}
            emptyTitle="No matches"
            emptyMessage="No slot-change request matches these filters. Clear a filter to see more."
            columns={[
              {
                key: 'student',
                header: 'Student',
                width: 'minmax(0, 1fr)',
                sortKey: 'student',
                render: (r) => (
                  <>
                    <span className="nm">{r.student?.fullName || 'Unknown student'}</span>
                    <span className="sub">{r.student?.studentId || ''}</span>
                  </>
                )
              },
              {
                key: 'course',
                header: 'Course · current slot',
                width: 'minmax(0, 1fr)',
                sortKey: 'course',
                render: (r) => {
                  const slot = r.currentSlot;
                  return (
                    <>
                      {[r.course?.courseCode, slot?.type].filter(Boolean).join(' · ') || 'Course not found'}
                      <span className="sub">
                        {slot ? [slotName(slot), slotWhen(slot).replace(/–.*$/, '')].filter(Boolean).join(' · ') : 'Slot no longer offered'}
                      </span>
                    </>
                  );
                }
              },
              showAdvisor
                ? { key: 'advisor', header: 'Advisor', width: 'minmax(0, 0.8fr)', sortKey: 'advisor', render: (r) => r.advisor?.fullName || 'No advisor' }
                : {
                    key: 'note',
                    header: 'Student’s note',
                    width: 'minmax(0, 1.3fr)',
                    sortKey: 'note',
                    render: (r) => {
                      const note = String(r.preferenceNote || '').trim();
                      return note ? (
                        <span className="scr-note" title={note}>
                          {note}
                        </span>
                      ) : (
                        <span className="scr-note mut">No note</span>
                      );
                    }
                  },
              {
                key: 'submitted',
                header: 'Submitted',
                width: '110px',
                sortKey: 'submitted',
                render: (r) => (
                  <>
                    {dayMonth(r.submittedAt)}
                    <span className="sub">{r.submittedAt ? formatTime(r.submittedAt) : ''}</span>
                  </>
                )
              },
              {
                key: 'status',
                header: 'Status',
                width: 'minmax(0, 1fr)',
                sortKey: 'status',
                render: (r) => {
                  const moved = outcome(r);
                  return (
                    <span className="scr-stc">
                      <span className={`chip ${TONE[r.status] || 'plain'}`}>{r.status}</span>
                      {moved && <span className="scr-nx">{moved}</span>}
                    </span>
                  );
                }
              }
            ]}
          />
          {pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </>
      )}
    </section>
  );
}
