import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Toast from '../../components/ui/Toast.jsx';
import TicketStrip from '../../components/paper/TicketStrip.jsx';
import SwapHead, { useAcceptCount, useSwapForm } from '../../components/swap/SwapHead.jsx';
import { dayMonth } from '../../utils/swap.js';
import WithdrawSwapRequestModal from '../../components/swap/WithdrawSwapRequestModal.jsx';
import { dateCell } from '../../components/requests/requestCells.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './MySwapRequestsPage.css';

const STATUSES = ['Open', 'Completed', 'Withdrawn', 'Expired'];
const CHIP_STATUS = { Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' };
const chipClass = (status) => statusChipClass(CHIP_STATUS[status] ?? status);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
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
const dateLabel = (r) => (isCompleter(r) ? 'Completed on' : 'Submitted');

const time = (r) => {
  const t = Date.parse(dateOf(r));
  return Number.isNaN(t) ? -Infinity : t;
};
const newestFirst = (rows) => [...rows].sort((a, b) => time(b) - time(a));

const compact = (text) =>
  String(text ?? '')
    .replace(/\s+/g, '')
    .toLowerCase();
function matches(r, search) {
  const wanted = compact(search);
  if ((r.courseCodeSet || []).some((code) => compact(code).includes(wanted))) return true;
  if (!/^\d+$/.test(wanted)) return false;
  const { before, after } = sides(r);
  return [before, after, ...(r.desiredGroupNumbers || [])].includes(Number(wanted));
}

const FILTER_FROM = 5;
const notBuiltYet = (err) => err?.status === 501 || err?.status === 404;

const COLUMNS = [
  {
    key: 'term',
    header: 'Term',
    width: '150px',
    render: (r) => (
      <>
        <b className="nm">{r.academicTerm?.label || '—'}</b>
        <span className="msr-part">{isCompleter(r) ? 'You completed it' : 'You submitted it'}</span>
      </>
    )
  },
  { key: 'before', header: 'Your group', width: '110px', render: (r) => groupText(sides(r).before) || '—' },
  { key: 'asked', header: 'Groups you asked for', width: 'minmax(150px, 1fr)', render: (r) => groupsText(r.desiredGroupNumbers) || '—' },
  { key: 'after', header: 'Moved into', width: '110px', render: (r) => groupText(sides(r).after) || '—' },
  {
    key: 'date',
    header: 'Date',
    width: '160px',
    render: (r) => (
      <>
        <span className="msr-date-k">{dateLabel(r)}</span>
        {dateCell(dateOf(r))}
      </>
    )
  },
  { key: 'status', header: 'Status', width: '130px', render: (r) => <span className={chipClass(r.status)}>{r.status}</span> }
];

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

function RequestDetails({ request, onClose, onWithdraw, justWithdrawn, headingRef, deadline }) {
  const { before, after } = sides(request);
  const completer = isCompleter(request);
  const codes = request.courseCodeSet || [];
  const wanted = request.desiredGroupNumbers || [];
  const moved = request.status === 'Completed';
  const ticket = ticketOf(request, completer, before, after, wanted);

  return (
    <Window title="Group details" icon="file" bodyClassName="win-b col msr-details">
      <div className="row wrap msr-details-head">
        <h2 className="h2" tabIndex={-1} ref={headingRef}>
          {completer ? 'A swap you completed' : 'Your swap request'}
          {request.academicTerm?.label ? ` · ${request.academicTerm.label}` : ''}
        </h2>
        <span className={chipClass(request.status)}>{request.status}</span>
        <span className="sp" />
        <button type="button" className="btn sm" onClick={onClose}>
          <i className="ic ic-x" aria-hidden="true" />
          Close
        </button>
      </div>

      {justWithdrawn && request.status === 'Withdrawn' && (
        <div className="alert ok" role="status">
          <i className="ic ic-check lg" aria-hidden="true" />
          <div className="col msr-alert-text">
            <b className="px">Request withdrawn</b>
            <span>Other students can no longer complete it.</span>
          </div>
        </div>
      )}

      <TicketStrip
        left={{ label: ticket.leftLabel, value: groupText(before) || '—' }}
        right={{ label: ticket.rightLabel, value: ticket.rightValue, tone: ticket.tone }}
      />
      <p className="msr-line">{requestLine(request, deadline)}</p>

      <dl className="dl">
        <dt>Your part</dt>
        <dd>{completer ? 'You completed another student’s request' : 'You submitted this request'}</dd>
        {moved && (
          <>
            <dt>Groups asked for</dt>
            <dd>{groupsText(wanted) || '—'}</dd>
          </>
        )}
        <dt>Courses</dt>
        <dd>
          {codes.length ? (
            <span className="row wrap msr-codes">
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
        <dt>{dateLabel(request)}</dt>
        <dd>{dateOf(request) ? formatDateTime(dateOf(request)) : '—'}</dd>
        {!completer && (
          <>
            <dt>Last change</dt>
            <dd>{request.updatedAt ? formatDateTime(request.updatedAt) : '—'}</dd>
          </>
        )}
      </dl>

      {!completer && request.status === 'Open' && (
        <div className="row wrap msr-actions">
          <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={onWithdraw}>
            Withdraw request…
          </button>
        </div>
      )}
    </Window>
  );
}

export default function MySwapRequestsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = STATUSES.includes(searchParams.get('status')) ? searchParams.get('status') : '';
  const search = (searchParams.get('search') || '').trim();
  const openId = searchParams.get('request') || '';
  const [searchText, setSearchText] = useState(search);
  const [view, setView] = useState({ status: 'loading', rows: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [withdrawing, setWithdrawing] = useState(null);
  const [withdrawnId, setWithdrawnId] = useState('');
  const headingRef = useRef(null);
  const location = useLocation();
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

  useEffect(() => {
    setSearchText((typed) => (typed.trim() === search ? typed : search));
  }, [search]);

  const setParams = (changes, push = false) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        return next;
      },
      { replace: !push }
    );

  const onSearchChange = (event) => {
    setSearchText(event.target.value);
    setParams({ search: event.target.value.trim() });
  };
  const onSearchKey = (event) => {
    if (event.key === 'Enter') event.preventDefault();
    if (event.key === 'Escape' && (searchText || search)) {
      event.preventDefault();
      setSearchText('');
      setParams({ search: '' });
    }
  };
  const clearAll = () => {
    setSearchText('');
    setParams({ search: '', status: '' });
  };

  const shown = useMemo(() => view.rows.filter((r) => (!status || r.status === status) && (!search || matches(r, search))), [view.rows, status, search]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, view.rows.filter((r) => r.status === s).length])), [view.rows]);

  const ready = view.status === 'ready' || view.status === 'refreshing';
  const busy = view.status === 'loading' || view.status === 'refreshing';
  const filtered = Boolean(status || search);
  const opened = ready ? view.rows.find((r) => String(r.id) === openId) || null : null;

  useEffect(() => {
    if (opened) headingRef.current?.focus();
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
    setToast(`Swap request withdrawn.${kept != null ? ` You stay in Group ${kept}.` : ''}`);
    setFormKey((key) => key + 1);
    retry();
    headingRef.current?.focus();
  };

  useEffect(() => {
    if (withdrawnId && withdrawnId !== openId) setWithdrawnId('');
  }, [openId, withdrawnId]);

  const toggleRequest = (r) => setParams({ request: String(r.id) === openId ? '' : String(r.id) }, true);
  const statusLine = STATUSES.filter((s) => counts[s] > 0)
    .map((s) => `${s} ${counts[s]}`)
    .join(' · ');

  return (
    <Shell path={['NORMAL_STUDENT', 'GROUP_SWAP', 'MY_SWAP_REQUESTS']}>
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

      {ready && (
        <>
          <Window label="Your swap requests" bodyClassName={null}>
            {(view.rows.length > FILTER_FROM || filtered) && (
              <div className="tbar">
                <form className="fb" role="search" aria-label="Search your swap requests" onSubmit={(e) => e.preventDefault()}>
                  <Field
                    id="msr-search"
                    label="Search"
                    type="search"
                    value={searchText}
                    onChange={onSearchChange}
                    onKeyDown={onSearchKey}
                    placeholder="Group number (3) or course code (CSEN 401)"
                    autoComplete="off"
                    className="msr-search"
                  />
                  <Field
                    id="msr-status"
                    label="Status"
                    as="select"
                    value={status}
                    onChange={(e) => setParams({ status: e.target.value })}
                    className={`msr-status ${status ? 'set' : ''}`.trim()}
                  >
                    <option value="">All statuses</option>
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {counts[s] > 0 ? `${s} (${counts[s]})` : s}
                      </option>
                    ))}
                  </Field>
                </form>
                {filtered && (
                  <div className="row wrap msr-chips" aria-label="Active filters">
                    {status && (
                      <span className="chipx">
                        Status: {status}
                        <button type="button" aria-label={`Remove the filter Status: ${status}`} onClick={() => setParams({ status: '' })}>
                          ×
                        </button>
                      </span>
                    )}
                    {search && (
                      <span className="chipx">
                        Search: {search}
                        <button
                          type="button"
                          aria-label={`Remove the search ${search}`}
                          onClick={() => {
                            setSearchText('');
                            setParams({ search: '' });
                          }}
                        >
                          ×
                        </button>
                      </span>
                    )}
                    <button type="button" className="btn sm" onClick={clearAll}>
                      Clear all
                    </button>
                  </div>
                )}
              </div>
            )}

            {view.rows.length > 0 && (
              <div className="rescap" aria-live="polite">
                <b>
                  {busy
                    ? 'Loading…'
                    : filtered
                      ? `${shown.length} of ${plural(view.rows.length, 'request', 'requests')} shown`
                      : plural(view.rows.length, 'request', 'requests')}
                </b>
                {statusLine && <span className="mut">{statusLine}</span>}
                <span className="sp" />
                <span className="mut">Newest first</span>
              </div>
            )}

            <DataTable
              label="Your swap requests"
              className="msr-table"
              columns={COLUMNS}
              rows={shown}
              getRowKey={(r) => String(r.id)}
              onRowClick={toggleRequest}
              getRowLabel={(r) => `Group details of the ${r.academicTerm?.label || ''} request, ${r.status}`.replace(/\s+/g, ' ')}
              selectedKey={opened ? openId : undefined}
              loading={view.status === 'refreshing'}
              emptyTitle={view.rows.length === 0 ? 'No swap requests' : 'No matches'}
              emptyMessage={
                view.rows.length === 0 ? (
                  <>
                    You have not submitted or completed a whole-schedule swap request yet.
                    <span className="msr-empty-action">
                      <Link className="btn sm" to="/student/swap">
                        Swap groups →
                      </Link>
                    </span>
                  </>
                ) : (
                  <>
                    No request matches these filters.
                    <span className="msr-empty-action">
                      <button type="button" className="btn sm" onClick={clearAll}>
                        Clear all
                      </button>
                    </span>
                  </>
                )
              }
            />
          </Window>

          {opened && (
            <RequestDetails
              request={opened}
              headingRef={headingRef}
              justWithdrawn={withdrawnId === openId}
              deadline={deadline}
              onWithdraw={() => setWithdrawing(opened)}
              onClose={() => setParams({ request: '' }, true)}
            />
          )}
        </>
      )}

      {withdrawing && (
        <WithdrawSwapRequestModal request={withdrawing} deadline={deadline} onClose={() => setWithdrawing(null)} onDone={onWithdrawn} onRefused={retry} />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
