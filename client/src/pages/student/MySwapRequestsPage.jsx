import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { SortHead, useSort } from '../../components/s3/sortHead.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { fuzzyMatch } from '../../utils/s3search.js';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import TicketStrip from '../../components/paper/TicketStrip.jsx';
import SwapHead, { useAcceptCount, useSwapForm } from '../../components/swap/SwapHead.jsx';
import { dayMonth } from '../../utils/swap.js';
import WithdrawSwapRequestModal from '../../components/swap/WithdrawSwapRequestModal.jsx';
import { dateCell } from '../../components/requests/requestCells.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './MySwapRequestsPage.css';

const CHIP_STATUS = { Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' };
const chipClass = (status) => statusChipClass(CHIP_STATUS[status] ?? status);

const groupText = (n) => (n == null ? null : `Group ${n}`);
const groupsText = (list = []) => (list.length ? `${list.length === 1 ? 'Group' : 'Groups'} ${list.join(', ')}` : null);
const isCompleter = (r) => r.role === 'completer';

function sides(r) {
  if (isCompleter(r)) {
    return { before: r.completedGroupNumber ?? null, after: r.status === 'Completed' ? (r.groupNumberAtSubmission ?? null) : null };
  }
  return { before: r.groupNumberAtSubmission ?? null, after: r.status === 'Completed' ? (r.completedGroupNumber ?? null) : null };
}

const dateOf = (r) => (isCompleter(r) ? (r.completedAt ?? r.updatedAt) : r.submittedAt);

const time = (r) => {
  const t = Date.parse(dateOf(r));
  return Number.isNaN(t) ? -Infinity : t;
};
const newestFirst = (rows) => [...rows].sort((a, b) => time(b) - time(a));

const notBuiltYet = (err) => err?.status === 501 || err?.status === 404;

function swapLine(r) {
  const { before, after } = sides(r);
  const from = groupText(before) || '—';
  const to = r.status === 'Completed' ? groupText(after) : groupsText(r.desiredGroupNumbers);
  return `${from} → ${to || '—'}`;
}

function ticketOf(request, completer, before, after, wanted) {
  if (request.status === 'Completed') {
    return { leftLabel: 'You left', rightLabel: 'You moved into', rightValue: groupText(after) || '—', tone: '' };
  }
  if (request.status === 'Open') {
    return {
      leftLabel: 'You leave',
      rightLabel: completer ? 'Asked for any of' : 'You move into any of',
      rightValue: groupsText(wanted) || '—',
      tone: ''
    };
  }
  return { leftLabel: 'You stayed in', rightLabel: 'You asked for', rightValue: groupsText(wanted) || '—', tone: 'none' };
}

function requestLine(request, deadline) {
  const until = dayMonth(deadline);
  if (request.status === 'Open') {
    return `Waiting for a student in one of these groups to accept. It expires at the deadline${until ? `, ${until}` : ''}.`;
  }
  if (request.status === 'Withdrawn') {
    const on = dayMonth(request.updatedAt);
    return `You withdrew it${on ? ` on ${on}` : ''}. Nobody can accept it.`;
  }
  if (request.status === 'Expired') {
    return `Nobody accepted it before the ${request.academicTerm?.label ? `${request.academicTerm.label} ` : ''}deadline.`;
  }
  const when = dayMonth(dateOf(request));
  return `The swap happened${when ? ` on ${when}` : ''}. Your lectures, tutorials and labs changed with it.`;
}

const weekSessions = (group) =>
  (group?.courses || []).flatMap((c) =>
    (c.slots || []).map((slot) => ({
      key: String(slot.slotId ?? `${c.course?.courseCode}-${slot.type}-${slot.groupNumber}-${slot.day}-${slot.startTime}`),
      type: slot.type,
      groupNumber: slot.groupNumber,
      code: c.course?.courseCode,
      name: c.course?.courseName,
      room: slot.room,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime
    }))
  );

// The week of the group(s) you asked for, loaded only when first opened.
function WantedWeek({ wanted }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(wanted[0] ?? null);
  const [groups, setGroups] = useState({ status: 'idle', list: [] });

  const wantLoad = open && groups.status === 'idle';
  useEffect(() => {
    if (!wantLoad || !user?.id) return undefined;
    let live = true;
    schedulesApi
      .swapGroups(user.id)
      .then((data) => live && setGroups({ status: 'ready', list: Array.isArray(data?.groups) ? data.groups : [] }))
      .catch(() => live && setGroups({ status: 'error', list: [] }));
    return () => {
      live = false;
    };
  }, [wantLoad, user?.id]);

  if (wanted.length === 0) return null;
  const shown = wanted.includes(pick) ? pick : wanted[0];
  const group = groups.list.find((g) => g.groupNumber === shown);
  const label = wanted.length === 1 ? `Group ${wanted[0]}’s week` : 'the weeks you asked for';

  return (
    <div className="msr-want">
      <button type="button" className="msr-tog" aria-expanded={open} aria-controls="msr-want-week" onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span> {open ? 'Hide' : 'Show'} {label}
      </button>
      {open && (
        <div id="msr-want-week" className="col msr-want-b">
          {wanted.length > 1 && (
            <div className="row wrap msr-picks" role="group" aria-label="Pick a group">
              {wanted.map((n) => (
                <button key={n} type="button" className={`btn sm ${n === shown ? 'on' : ''}`.trim()} aria-pressed={n === shown} onClick={() => setPick(n)}>
                  Group {n}
                </button>
              ))}
            </div>
          )}
          {groups.status === 'loading' || groups.status === 'idle' ? (
            <p className="px msr-loading" role="status">
              Loading
              <span className="cur" />
            </p>
          ) : group ? (
            <div className="msr-cal">
              <WeeklyCalendar compact label={`Weekly schedule of Group ${shown}`} sessions={weekSessions(group)} />
            </div>
          ) : (
            <p className="mut msr-line">Group {shown}’s week can’t be shown right now.</p>
          )}
        </div>
      )}
    </div>
  );
}

function OpenRequest({ request, deadline, onWithdraw, lineRef, highlight }) {
  const { before } = sides(request);
  const wanted = [...(request.desiredGroupNumbers || [])].sort((a, b) => a - b);
  const ticket = ticketOf(request, false, before, null, wanted);
  return (
    <Window title="Your open request" icon="file" className={highlight ? 'msr-open on' : 'msr-open'} bodyClassName="win-b col msr-open-b">
      <TicketStrip
        left={{ label: ticket.leftLabel, value: groupText(before) || '—' }}
        right={{ label: ticket.rightLabel, value: ticket.rightValue, tone: ticket.tone }}
      />
      <p className="msr-line" tabIndex={-1} ref={lineRef}>
        {requestLine(request, deadline)}
      </p>
      <WantedWeek wanted={wanted} />
      <div className="row msr-actions">
        <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={onWithdraw}>
          Withdraw request…
        </button>
      </div>
    </Window>
  );
}

function PastDetails({ request, justWithdrawn, lineRef }) {
  const wanted = request.desiredGroupNumbers || [];
  const askedMany = request.status === 'Completed' && !isCompleter(request) && wanted.length > 1;
  return (
    <div className="msr-more" id={`msr-more-${request.id}`}>
      {justWithdrawn && request.status === 'Withdrawn' && (
        <p className="msr-done" role="status">
          <i className="ic ic-check" aria-hidden="true" /> Request withdrawn. Other students can no longer complete it.
        </p>
      )}
      <p className="msr-line" tabIndex={-1} ref={lineRef}>
        {requestLine(request, null)}
        {askedMany ? ` You had asked for ${groupsText(wanted)}.` : ''}
      </p>
    </div>
  );
}

export default function MySwapRequestsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('request') || '';
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [withdrawing, setWithdrawing] = useState(null);
  const [withdrawnId, setWithdrawnId] = useState('');
  const lineRef = useRef(null);
  const location = useLocation();
  // Opened by link or refresh: Back has no history, so it goes to the parent page.
  const [openedDirectly] = useState(location.key === 'default');
  const navigate = useNavigate();
  const [toast, setToast] = useState(location.state?.toast || '');
  const closeToast = useCallback(() => setToast(''), []);
  const [formKey, setFormKey] = useState(0);
  const form = useSwapForm(formKey);
  const acceptCount = useAcceptCount();
  const deadline = form.data?.deadline?.date || null;

  useEffect(() => {
    if (location.state?.toast) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    swapRequestsApi
      .mine({ signal: controller.signal })
      .then((data) => {
        const rows = newestFirst(Array.isArray(data?.requests) ? data.requests : Array.isArray(data) ? data : []);
        setView({ status: 'ready', rows, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: notBuiltYet(err) ? 'unavailable' : 'error', rows: [], error: err.message });
      });
    return () => controller.abort();
  }, [loadKey]);

  const setParams = (changes, push = false) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        return next;
      },
      { replace: !push }
    );

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const openRequest = ready ? view.rows.find((r) => r.status === 'Open' && !isCompleter(r)) || null : null;
  const past = ready ? view.rows.filter((r) => r !== openRequest) : [];
  const [pastQ, setPastQ] = useState('');
  const [pastStatus, setPastStatus] = useState('');
  const { sort, onSort, sortRows } = useSort('date', 'desc', ['date']);
  const pastBase = past.filter((r) => !pastQ.trim() || fuzzyMatch(pastQ, `${swapLine(r)} ${r.academicTerm?.label || ''}`));
  const pastShown = sortRows(
    pastBase.filter((r) => !pastStatus || r.status === pastStatus),
    { swap: (r) => swapLine(r), date: (r) => Date.parse(dateOf(r)) || 0, status: (r) => r.status || '' }
  );
  const { pageRows: pastRows, pager } = usePagedRows(pastShown, { id: 'mySwapPast', resetKey: JSON.stringify([pastQ, pastStatus, sort]) });
  const pastStatuses = [...new Set(past.map((r) => r.status).filter(Boolean))];
  const opened = ready ? view.rows.find((r) => String(r.id) === openId) || null : null;

  useEffect(() => {
    if (opened) lineRef.current?.focus();
  }, [openId, Boolean(opened)]);

  const retry = () => setLoadKey((k) => k + 1);

  const onWithdrawn = (data) => {
    const id = String(withdrawing.id);
    setView((current) => ({
      ...current,
      rows: current.rows.map((r) => (String(r.id) === id ? { ...r, ...(data?.id != null ? data : {}), status: 'Withdrawn' } : r))
    }));
    const kept = withdrawing.groupNumberAtSubmission;
    setWithdrawing(null);
    setWithdrawnId(id);
    setParams({ request: id });
    setToast(`Swap request withdrawn.${kept != null ? ` You stay in Group ${kept}.` : ''}`);
    setFormKey((key) => key + 1);
    retry();
  };

  useEffect(() => {
    if (withdrawnId && withdrawnId !== openId) setWithdrawnId('');
  }, [openId, withdrawnId]);

  const toggleRequest = (r) => setParams({ request: String(r.id) === openId ? '' : String(r.id) }, true);
  const openHere = openRequest && String(openRequest.id) === openId;

  return (
    <Shell path={['NORMAL_STUDENT', 'GROUP_SWAP', 'MY_SWAP_REQUESTS']} backTo={openedDirectly ? '/student/swap' : undefined}>
      <SwapHead current="requests" form={form} acceptCount={acceptCount} />

      {view.status === 'loading' && (
        <Window title="Your swap requests" icon="list">
          <div className="col msr-state" role="status">
            <p className="px msr-loading">
              Loading
              <span className="cur" />
            </p>
          </div>
        </Window>
      )}

      {view.status === 'unavailable' && (
        <Window title="Your swap requests" icon="list">
          <div className="col msr-state">
            <div className="alert info" role="status">
              <i className="ic ic-clock lg" aria-hidden="true" />
              <div className="col msr-alert-text">
                <b className="px">Not available yet</b>
                <span>Your swap requests can't be listed yet. They appear here as soon as they can.</span>
              </div>
            </div>
            <button type="button" className="btn" onClick={retry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Check again
            </button>
          </div>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col msr-alert-text">
            <b className="px">Could not load your swap requests</b>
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

      {ready && view.rows.length === 0 && (
        <section className="win">
          <div className="empty">
            <b className="px">No swap requests</b>
            <br />
            You have not submitted or completed a whole-schedule swap request yet.
            <span className="msr-empty-action">
              <Link className="btn sm" to="/student/swap">
                Swap groups →
              </Link>
            </span>
          </div>
        </section>
      )}

      {(openRequest || past.length > 0) && (
        <div className={`msr-grid ${openRequest && past.length > 0 ? 'two' : ''}`.trim()}>
          {openRequest && (
            <OpenRequest
              request={openRequest}
              deadline={deadline}
              highlight={openHere}
              lineRef={openHere ? lineRef : undefined}
              onWithdraw={() => setWithdrawing(openRequest)}
            />
          )}

          {past.length > 0 && (
            <section className="win s3" aria-labelledby="msr-past-h">
              <DefsToolbar
                search={{ label: 'Search past requests', placeholder: 'Group or term', value: pastQ, onChange: setPastQ }}
                views={
                  pastStatuses.length > 1
                    ? {
                        label: 'Show',
                        value: pastStatus,
                        options: [{ value: '', label: 'All', count: pastBase.length }, ...pastStatuses.map((x) => ({ value: x, label: x, count: pastBase.filter((r) => r.status === x).length }))],
                        onChange: setPastStatus
                      }
                    : undefined
                }
                onClearAll={() => setPastQ('')}
              />
              <div className="rescap">
                <b id="msr-past-h">
                  Past requests · {pastShown.length} of {past.length}
                </b>
              </div>
              <div className="tbl msr-list" role="group" aria-labelledby="msr-past-h" aria-busy={view.status === 'refreshing'}>
                <div className="th msr-row">
                  <span>
                    <SortHead label="Swap" sortKey="swap" sort={sort} onSort={onSort} />
                  </span>
                  <span>
                    <SortHead label="Date" sortKey="date" sort={sort} onSort={onSort} />
                  </span>
                  <span>
                    <SortHead label="Status" sortKey="status" sort={sort} onSort={onSort} />
                  </span>
                  <span aria-hidden="true" />
                </div>
                {pastRows.length === 0 && <p className="cap">No request matches these filters.</p>}
                {pastRows.map((r) => {
                  const key = String(r.id);
                  const open = key === openId;
                  return (
                    <Fragment key={key}>
                      <button
                        type="button"
                        className={`tr msr-row ${open ? 'sel' : ''}`.trim()}
                        aria-expanded={open}
                        aria-controls={open ? `msr-more-${key}` : undefined}
                        onClick={() => toggleRequest(r)}
                      >
                        <span>
                          <b className="nm">{swapLine(r)}</b>
                          <span className="sub">
                            {r.academicTerm?.label || ''}
                            {isCompleter(r) ? ' · you accepted it' : ''}
                          </span>
                        </span>
                        <span>{dateCell(dateOf(r))}</span>
                        <span>
                          <span className={chipClass(r.status)}>{r.status}</span>
                        </span>
                        <span className="msr-mark" aria-hidden="true">
                          {open ? '▾' : '▸'}
                        </span>
                      </button>
                      {open && <PastDetails request={r} justWithdrawn={withdrawnId === key} lineRef={lineRef} />}
                    </Fragment>
                  );
                })}
              </div>
              {pager.total > 0 && (
                <div className="lp-foot">
                  <ListPager pager={pager} />
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {withdrawing && (
        <WithdrawSwapRequestModal request={withdrawing} deadline={deadline} onClose={() => setWithdrawing(null)} onDone={onWithdrawn} onRefused={retry} />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
