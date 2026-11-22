import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import SwapTabs from '../../components/swap/SwapTabs.jsx';
import CompleteSwapModal from '../../components/swap/CompleteSwapModal.jsx';
import { dateCell } from '../../components/requests/requestCells.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { DAYS, SLOT_STYLE, SLOT_TYPES } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import './RequestsToAcceptPage.css';

/*
 * Normal Student "Group swap", Requests to accept tab.
 * The list (req 36, GET /api/swapRequests/open, built on the server): other students' Open whole-schedule swap requests
 * that this student could complete. The server already keeps only the ones where this student's group is one of the
 * desired groups, with exactly the same subjects and term, and both schedules processed. The requester stays anonymous:
 * only their current group, their complete schedule and the groups they asked for are shown. Oldest first.
 * req 37: "Complete swap …" on an opened request, confirmed in a window, moves this student into the requester's
 * current group (and the requester into this student's group), with every lecture, tutorial and lab slot.
 * POST /api/swapRequests/:id/complete still answers 501 on the server, so the window says "not available yet" and
 * nothing changes until a teammate builds it (expected answer: services/swapRequestsApi.js).
 * The opened request is kept in the URL (?request=<id>), so a reload or Back keeps it.
 * Layout follows THEME.md v1.8: clickable rows with the › box (7.21), the swap drawn as a ticket (7.27), no KPI tiles.
 */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const groupText = (n) => (n == null ? null : `Group ${n}`);
const groupsText = (list = []) => (list.length ? `${list.length === 1 ? 'Group' : 'Groups'} ${list.join(', ')}` : null);
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);
const sessionKey = (s) => String(s.slotId ?? `${s.code}-${s.type}-${s.groupNumber}-${s.day}-${s.startTime}`);

// Oldest first on the page, whatever order the server sends: the request waiting longest comes first.
const time = (r) => {
  const t = Date.parse(r?.submittedAt);
  return Number.isNaN(t) ? Infinity : t;
};
const oldestFirst = (rows) => [...rows].sort((a, b) => time(a) - time(b));

// Every session of the requester's schedule, one row each, in week order.
const sessionsOf = (schedule) =>
  (schedule?.courses || [])
    .flatMap((c) => (c.slots || []).map((slot) => ({ ...slot, code: c.course?.courseCode, name: c.course?.courseName })))
    .sort(
      (a, b) =>
        DAYS.indexOf(a.day) - DAYS.indexOf(b.day) ||
        String(a.startTime).localeCompare(String(b.startTime)) ||
        SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type)
    );

const COLUMNS = [
  { key: 'group', header: 'Their group', width: '140px', render: (r) => <b className="nm">{groupText(r.requesterGroup) || '—'}</b> },
  { key: 'asked', header: 'Groups they asked for', width: 'minmax(180px, 1fr)', render: (r) => groupsText(r.desiredGroupNumbers) || '—' },
  { key: 'courses', header: 'Courses', width: '110px', render: (r) => (r.schedule?.courses || []).length },
  { key: 'submitted', header: 'Submitted ▴', width: '170px', render: (r) => dateCell(r.submittedAt) },
  {
    key: 'go',
    header: '',
    width: 'max-content',
    render: () => (
      <span className="go" aria-hidden="true">
        <i className="ic ic-up" />
      </span>
    )
  }
];

const SESSION_COLUMNS = [
  { key: 'day', header: 'Day', width: '130px', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '130px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'code', header: 'Course', width: 'minmax(0,1.4fr)', render: (s) => `${s.code || '—'}${s.name ? ` · ${s.name}` : ''}` },
  {
    key: 'type',
    header: 'Type',
    width: '140px',
    render: (s) => <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`.trim()}>{s.type}</span>
  },
  { key: 'group', header: 'Group', width: 'minmax(0,1fr)', render: (s) => sessionGroup(s) },
  { key: 'room', header: 'Room', width: '110px', render: (s) => s.room || '—' }
];

// The opened request: a ticket (you leave your group → you move into theirs), its facts, the requester's complete
// schedule (the one this student would get) and the Complete swap action.
function RequestDetails({ request, myGroup, onClose, onComplete, headingRef }) {
  const schedule = request.schedule || {};
  const sessions = sessionsOf(schedule);
  const codes = (schedule.courses || []).map((c) => c.course?.courseCode).filter(Boolean);
  const theirGroup = groupText(request.requesterGroup) || 'their group';

  return (
    <Window title="Swap details" icon="file" bodyClassName="win-b col rta-details">
      <div className="row wrap rta-details-head">
        <h2 className="h2" tabIndex={-1} ref={headingRef}>
          Swap into {theirGroup}
        </h2>
        <span className={statusChipClass('Swap Request Open')}>Open</span>
        <span className="sp" />
        <button type="button" className="btn sm" onClick={onClose}>
          <i className="ic ic-x" aria-hidden="true" />
          Close
        </button>
      </div>

      <div className="ticket rta-ticket" role="group" aria-label="Groups of this swap">
        <div className="tk-s">
          <small>You leave</small>
          <b>{myGroup ?? '—'}</b>
          <small>{groupText(myGroup) || 'Group not set'}</small>
        </div>
        <div className="tk-x" aria-hidden="true">
          →
        </div>
        <div className="tk-s get">
          <small>You move into</small>
          <b>{request.requesterGroup ?? '—'}</b>
          <small>{groupText(request.requesterGroup) || 'Group not set'}</small>
        </div>
      </div>

      <dl className="dl">
        <dt>Groups they asked for</dt>
        <dd>{groupsText(request.desiredGroupNumbers) || '—'}</dd>
        <dt>Courses</dt>
        <dd>
          {codes.length ? (
            <span className="row wrap rta-codes">
              {codes.map((code) => (
                <span key={code} className="chip">
                  {code}
                </span>
              ))}
            </span>
          ) : (
            '—'
          )}
        </dd>
        <dt>Credit hours</dt>
        <dd>{hoursLabel(schedule.totalCreditHours)}</dd>
        <dt>Submitted</dt>
        <dd>{request.submittedAt ? formatDateTime(request.submittedAt) : '—'}</dd>
      </dl>

      <h3 className="h2 rta-sub">Weekly schedule of {theirGroup}</h3>
      <p className="mut rta-note">This is the schedule you get if you complete the swap. Your subjects stay the same.</p>
      <WeeklyCalendar
        label={`Weekly schedule of ${theirGroup}`}
        sessions={sessions.map((s) => ({
          key: sessionKey(s),
          type: s.type,
          groupNumber: s.groupNumber,
          code: s.code,
          name: s.name,
          room: s.room,
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime
        }))}
      />
      <DataTable
        label={`Sessions of ${theirGroup}`}
        className="rta-sessions"
        columns={SESSION_COLUMNS}
        rows={sessions}
        getRowKey={sessionKey}
        emptyTitle="No sessions"
        emptyMessage="This schedule has no lecture, tutorial or lab."
      />

      <div className="row wrap rta-actions">
        <button type="button" className="btn pri" onClick={onComplete}>
          <i className="ic ic-check" aria-hidden="true" />
          Complete swap …
        </button>
      </div>
    </Window>
  );
}

export default function RequestsToAcceptPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('request') || '';
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [completing, setCompleting] = useState(null); // the request in the confirm window (req 37)
  const [done, setDone] = useState(null); // { from, to } after a completed swap
  const headingRef = useRef(null);
  const doneRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    swapRequestsApi
      .open({ signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 404: no schedule this term, so there is nothing this student could complete.
        setView({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [loadKey]);

  const data = view.data;
  const ready = view.status === 'ready' || view.status === 'refreshing';
  const rows = useMemo(() => oldestFirst(Array.isArray(data?.requests) ? data.requests : []), [data]);
  const myGroup = data?.myGroup ?? null;
  const termText = data?.academicTerm?.label || '';
  const deadlineText = data?.deadline?.date ? formatDate(data.deadline.date) : '';
  const opened = ready ? rows.find((r) => String(r.id) === openId) || null : null;

  // Opening a request moves focus (and the scroll) to its details.
  useEffect(() => {
    if (opened) headingRef.current?.focus();
  }, [openId, Boolean(opened)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const retry = () => setLoadKey((k) => k + 1);
  const setOpen = (id, push = true) => setSearchParams(id ? { request: id } : {}, { replace: !push });
  const toggleRequest = (r) => setOpen(String(r.id) === openId ? '' : String(r.id));

  // req 37: the swap is done. Close the request, say where the student is now, and reload: the list depends on the group.
  const onCompleted = (result) => {
    const to = result?.myGroup ?? completing.requesterGroup;
    setDone({ from: myGroup, to });
    setCompleting(null);
    setOpen('', false);
    retry();
  };

  // A refused completion (taken by another student, withdrawn, expired...): close the request and reload the list.
  const onRefused = () => {
    setOpen('', false);
    retry();
  };

  const subtitle = termText
    ? `${termText}${myGroup != null ? ` · Your group ${myGroup}` : ''}${deadlineText ? ` · Swap deadline ${deadlineText}` : ''}`
    : 'Other students’ open swap requests you can complete.';

  return (
    <Shell path={['NORMAL_STUDENT', 'GROUP_SWAP', 'REQUESTS_TO_ACCEPT']}>
      <PageHead title="Group swap" subtitle={subtitle} />
      <SwapTabs current="accept" />

      {done && (
        <div className="alert ok" role="status" tabIndex={-1} ref={doneRef}>
          <i className="ic ic-check lg" aria-hidden="true" />
          <div className="col rta-alert-text">
            <b className="px">Swap completed</b>
            <span>
              You are now in {groupText(done.to) || 'the new group'}
              {done.from != null ? `, and the other student is in ${groupText(done.from)}` : ''}. Your lectures, tutorials and labs changed
              with it.
            </span>
            <div className="row wrap rta-done-actions">
              <Link className="btn sm" to="/student/schedule">
                My schedule →
              </Link>
              <button type="button" className="btn sm" onClick={() => setDone(null)}>
                <i className="ic ic-x" aria-hidden="true" />
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'loading' && (
        <Window title="Requests to accept" icon="inbox">
          <div className="col rta-state" role="status">
            <p className="px rta-loading">
              Loading
              <span className="cur" />
            </p>
          </div>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col rta-alert-text">
            <b className="px">Could not load the requests</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={retry}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'none' && (
        <Window title="Requests to accept" icon="inbox">
          <div className="empty">
            <b className="px">No schedule yet</b>
            <br />
            {view.error || 'You have no schedule this term yet, so there is no swap you could complete.'}
          </div>
        </Window>
      )}

      {ready && data?.reason && (
        <Window title="Requests to accept" icon="inbox">
          <div className="empty">
            <b className="px">Swaps are closed</b>
            <br />
            {data.reason} No swap can be completed.
          </div>
        </Window>
      )}

      {ready && !data?.reason && (
        <>
          <Window title="Requests to accept" icon="inbox" bodyClassName={null}>
            {rows.length > 0 && (
              <div className="rescap" aria-live="polite">
                <b>{view.status === 'refreshing' ? 'Loading…' : plural(rows.length, 'request you can complete', 'requests you can complete')}</b>
                <span className="mut">Students in other groups who want to move into {groupText(myGroup) || 'your group'}</span>
              </div>
            )}

            <DataTable
              label="Requests you can complete"
              className="rta-table"
              columns={COLUMNS}
              rows={rows}
              getRowKey={(r) => String(r.id)}
              onRowClick={toggleRequest}
              getRowLabel={(r) => `Swap details: move into ${groupText(r.requesterGroup) || 'their group'}`}
              selectedKey={opened ? openId : undefined}
              loading={view.status === 'refreshing'}
              emptyTitle="No requests to accept"
              emptyMessage={
                <>
                  No other student has an open request to move into {groupText(myGroup) || 'your group'} right now.
                  <span className="rta-empty-action">
                    <Link className="btn sm" to="/student/swap">
                      Swap groups →
                    </Link>
                  </span>
                </>
              }
            />
          </Window>

          {opened && (
            <RequestDetails
              request={opened}
              myGroup={myGroup}
              headingRef={headingRef}
              onComplete={() => setCompleting(opened)}
              onClose={() => setOpen('')}
            />
          )}
        </>
      )}

      {completing && (
        <CompleteSwapModal
          request={completing}
          myGroup={myGroup}
          onClose={() => setCompleting(null)}
          onDone={onCompleted}
          onRefused={onRefused}
        />
      )}
    </Shell>
  );
}
