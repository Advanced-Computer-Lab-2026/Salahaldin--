import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
const matches = (r, search) =>
  [r.student?.studentId, r.student?.fullName, r.course?.courseCode].some((value) => compact(value).includes(search));

const cairoDay = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);
};
const advisorKey = (r) => (r.advisor?.id || r.advisor?._id ? String(r.advisor.id || r.advisor._id) : NO_ADVISOR);
const dayLabel = (iso) => formatDate(`${iso}T12:00:00Z`).replace(/\s\d{4}$/, '');

function nextStep(r) {
  if (r.status === 'Pending') return { mine: true, text: 'pick a new group, or reject.' };
  if (r.status === 'Approved') {
    const to = r.response?.replacementSlot;
    return { mine: false, text: to ? `Moved to ${slotName(to)}.` : 'Moved.' };
  }
  if (r.status === 'Rejected') return { mine: false, text: `Kept ${slotName(r.currentSlot)}.` };
  return { mine: false, text: 'The student withdrew it.' };
}

export default function SlotChangeRequestsList({ showAdvisor = false, emptyText, onLoaded }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = (searchParams.get('search') || '').trim();
  const [searchText, setSearchText] = useState(search);
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [panel, setPanel] = useState(false);
  const [hidden, setHidden] = useState(false);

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
  }, [loadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const advisors = useMemo(() => {
    const seen = new Map();
    view.rows.forEach((r) => {
      const key = advisorKey(r);
      if (key !== NO_ADVISOR && !seen.has(key)) seen.set(key, r.advisor.fullName || 'Unknown advisor');
    });
    const list = [...seen.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return view.rows.some((r) => advisorKey(r) === NO_ADVISOR) ? [...list, { value: NO_ADVISOR, label: 'No advisor' }] : list;
  }, [view.rows]);
  const courses = useMemo(
    () => [...new Set(view.rows.map((r) => r.course?.courseCode).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [view.rows]
  );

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

  const shown = useMemo(() => {
    const wanted = compact(search);
    return view.rows.filter((r) => {
      if (wanted && !matches(r, wanted)) return false;
      if (status && r.status !== status) return false;
      if (advisor && advisorKey(r) !== advisor) return false;
      if (course && r.course?.courseCode !== course) return false;
      if (!reversed && (from || to)) {
        const day = cairoDay(r.submittedAt);
        if (!day || (from && day < from) || (to && day > to)) return false;
      }
      return true;
    });
  }, [view.rows, search, status, advisor, course, from, to, reversed]);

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
  const onSearchKey = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      setParams({ search: searchText.trim() });
    }
    if (event.key === 'Escape' && (searchText || search)) {
      event.preventDefault();
      setSearchText('');
      setParams({ search: '' });
    }
  };

  const advisorLabel = advisors.find((a) => a.value === advisor)?.label;
  const chips = [
    status && { key: 'status', label: `Status: ${status}`, drop: { status: '' } },
    advisor && { key: 'advisor', label: `Advisor: ${advisorLabel || 'Unknown advisor'}`, drop: { advisor: '' } },
    course && { key: 'course', label: `Course: ${course}`, drop: { course: '' } },
    from && !reversed && { key: 'from', label: `Submitted from ${dayLabel(from)}`, drop: { from: '' } },
    to && !reversed && { key: 'to', label: `Submitted to ${dayLabel(to)}`, drop: { to: '' } },
    search && { key: 'search', label: `Search: ${search}`, drop: { search: '' } }
  ].filter(Boolean);
  const moreCount = [course, from, to].filter(Boolean).length;
  const anything = chips.length > 0 || reversed;
  const retry = () => setLoadKey((k) => k + 1);
  const pendingCount = view.rows.filter((r) => r.status === 'Pending').length;

  return (
    <section className="win scr-win" aria-label="Slot-change requests">
      {view.status === 'loading' && (
        <div className="win-b" role="status">
          <p className="px">
            Loading
            <span className="cur" />
          </p>
        </div>
      )}

      {view.status === 'error' && (
        <div className="win-b col" style={{ gap: 12 }}>
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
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
          <div className="tbar">
            {!hidden && (
              <>
                <div className="fb" role="search" aria-label="Search and filter slot-change requests">
                  <span className="scr-srch">
                    <i className="ic ic-search" aria-hidden="true" />
                    <input
                      className="scr-srchin"
                      type="search"
                      aria-label="Search by student ID, name or course code"
                      placeholder="Search by student ID, name or course code"
                      value={searchText}
                      onChange={(event) => setSearchText(event.target.value)}
                      onKeyDown={onSearchKey}
                      autoComplete="off"
                    />
                  </span>
                  <label className="scr-dd">
                    <span className="scr-ddl">Status</span>
                    <select className={`scr-sel ${status ? 'set' : ''}`.trim()} value={status} onChange={(e) => setParams({ status: e.target.value })}>
                      <option value="">Any</option>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                  {showAdvisor && (
                    <label className="scr-dd">
                      <span className="scr-ddl">Advisor</span>
                      <select className={`scr-sel ${advisor ? 'set' : ''}`.trim()} value={advisor} onChange={(e) => setParams({ advisor: e.target.value })}>
                        <option value="">Any</option>
                        {advisors.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button type="button" className="btn sm" aria-expanded={panel} onClick={() => setPanel((open) => !open)}>
                    More filters{moreCount ? ` (${moreCount})` : ''}…
                  </button>
                </div>
                {panel && (
                  <div className="fpanel scr-panel" role="group" aria-label="More filters">
                    <div className="scr-ph">
                      <b>More filters</b>
                      <button type="button" className="tg" onClick={() => setPanel(false)}>
                        × Close
                      </button>
                    </div>
                    <div className={`field ${course ? 'set' : ''}`.trim()}>
                      <label htmlFor="scr-course">Course</label>
                      <select id="scr-course" className="inp" value={course} onChange={(e) => setParams({ course: e.target.value })}>
                        <option value="">Any</option>
                        {courses.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={`field ${reversed ? 'err' : ''}`.trim()}>
                      <label htmlFor="scr-from">Submitted from</label>
                      <input
                        id="scr-from"
                        className="inp"
                        type="date"
                        value={from}
                        onChange={(e) => setParams({ from: e.target.value })}
                        aria-invalid={reversed}
                        aria-describedby={reversed ? 'scr-date-err' : undefined}
                      />
                    </div>
                    <div className={`field ${reversed ? 'err' : ''}`.trim()}>
                      <label htmlFor="scr-to">Submitted to</label>
                      <input
                        id="scr-to"
                        className="inp"
                        type="date"
                        value={to}
                        onChange={(e) => setParams({ to: e.target.value })}
                        aria-invalid={reversed}
                        aria-describedby={reversed ? 'scr-date-err' : undefined}
                      />
                      {reversed && (
                        <span className="msg-err" id="scr-date-err" role="alert">
                          The from date must be on or before the to date.
                        </span>
                      )}
                    </div>
                    <div className="scr-pf">
                      <span className="sp" />
                      <button type="button" className="btn" onClick={() => setPanel(false)}>
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            <div className="row scr-chips" aria-label="Active filters">
              {chips.map((chip) => (
                <span key={chip.key} className="chipx">
                  {chip.label}
                  <button
                    type="button"
                    aria-label={`Remove ${chip.label}`}
                    onClick={() => {
                      if (chip.key === 'search') setSearchText('');
                      setParams(chip.drop);
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
              {anything && (
                <button type="button" className="btn sm" onClick={clearAll}>
                  Clear all
                </button>
              )}
              <span className="sp" />
              <button type="button" className="disc" aria-expanded={!hidden} onClick={() => setHidden((h) => !h)}>
                <span className="bx">{hidden ? '+' : '−'}</span>
                {hidden ? `Show filters${chips.length ? ` (${chips.length} active)` : ''}` : 'Hide filters'}
              </button>
            </div>
          </div>

          <div className="rescap" aria-live="polite">
            <b>
              {view.status === 'refreshing' ? 'Loading…' : `${shown.length} of ${view.rows.length} ${view.rows.length === 1 ? 'request' : 'requests'}`}
            </b>
            {pendingCount > 0 && <span className="scr-pend">{pendingCount} pending</span>}
            <span className="sp" />
            <span className="mut">Newest first</span>
            <button type="button" className="btn sm" onClick={retry} disabled={view.status === 'refreshing'}>
              <i className="ic ic-clock" aria-hidden="true" />
              Refresh
            </button>
          </div>

          <div className={`tbl scr-tbl ${showAdvisor ? 'adv' : ''}`.trim()}>
            {shown.length > 0 && (
              <div className="th scr-grid" aria-hidden="true">
                <span>Student</span>
                <span>Course · part · now</span>
                {showAdvisor && <span>Advisor</span>}
                <span>Submitted</span>
                <span>Status · next step</span>
                <span />
              </div>
            )}
            {shown.map((r) => {
              const next = nextStep(r);
              const slot = r.currentSlot;
              return (
                <Link
                  key={r.id}
                  className="tr scr-grid scr-row"
                  to={encodeURIComponent(r.id)}
                  aria-label={`Open the request from ${r.student?.fullName || 'this student'}`}
                >
                  <span>
                    <span className="nm">{r.student?.fullName || 'Unknown student'}</span>
                    <span className="sub">{r.student?.studentId || ''}</span>
                  </span>
                  <span>
                    {[r.course?.courseCode, slot?.type].filter(Boolean).join(' · ') || 'Course not found'}
                    <span className="sub">{slot ? `Now ${[slotName(slot), slotWhen(slot).replace(/–.*$/, '')].filter(Boolean).join(' · ')}` : 'Slot no longer offered'}</span>
                  </span>
                  {showAdvisor && <span>{r.advisor?.fullName || 'No advisor'}</span>}
                  <span className="scr-upd">
                    {dayMonth(r.submittedAt)}
                    <span className="sub">{r.submittedAt ? formatTime(r.submittedAt) : ''}</span>
                  </span>
                  <span className="scr-stc">
                    <span className={`chip ${TONE[r.status] || 'plain'}`}>{r.status}</span>
                    <span className="scr-nx">
                      {next.mine && <b>Your turn:</b>} {next.text}
                    </span>
                  </span>
                  <span className="go" aria-hidden="true">
                    <i className="ic ic-up" />
                  </span>
                </Link>
              );
            })}
            {shown.length === 0 && (
              <Empty
                action={
                  <button type="button" className="btn sm" onClick={clearAll}>
                    Clear all
                  </button>
                }
              >
                No slot-change request matches these filters.
              </Empty>
            )}
          </div>
        </>
      )}
    </section>
  );
}
