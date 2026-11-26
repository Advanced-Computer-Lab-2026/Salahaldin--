import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Slip from '../paper/Slip.jsx';
import { Empty } from '../paper/NextBox.jsx';
import WithdrawSlotChangeModal from './WithdrawSlotChangeModal.jsx';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import { errorText } from '../../utils/cleanMessage.js';
import { formatTime } from '../../utils/formatDate.js';
import { dayMonth } from '../../utils/swap.js';
import { slotName, slotWhen } from '../../utils/slotChange.js';
import './MySlotChangeRequests.css';

const FILTERS = ['All', 'Pending', 'Approved', 'Rejected', 'Withdrawn'];
const TONE = { Pending: 'amber', Approved: 'green', Rejected: 'red', Withdrawn: 'plain' };

const stamp = (value) => (value ? `${dayMonth(value)}, ${formatTime(value)}` : '');
const roleName = (role) => (role === 'COORDINATOR' || /coordinator/i.test(role || '') ? 'Coordinator' : 'Advisor');

function statusLine(request, isFinal) {
  const who = request.response?.respondedBy?.fullName;
  if (request.status === 'Pending') return isFinal ? 'Not answered before processing' : 'Waiting for your advisor or the coordinator';
  if (request.status === 'Approved') return who ? `Moved · by ${who}` : 'Moved';
  if (request.status === 'Rejected') return who ? `Not changed · by ${who}` : 'Not changed';
  return 'You withdrew it';
}

function ticketRight(request) {
  const slot = request.currentSlot;
  if (request.status === 'Approved') {
    const to = request.response?.replacementSlot;
    return {
      label: 'Moved to',
      value: to?.groupNumber != null ? String(to.groupNumber) : '—',
      sub: [to?.type, slotWhen(to)].filter(Boolean).join(' · '),
      tone: ''
    };
  }
  if (request.status === 'Pending') return { label: 'You asked to move', value: '?', sub: 'waiting for a reply', tone: 'none' };
  return {
    label: 'You stay in',
    value: slot?.groupNumber != null ? String(slot.groupNumber) : '—',
    sub: [slotName(slot), slotWhen(slot)].filter(Boolean).join(' · '),
    tone: 'kept'
  };
}

function replySlip(request) {
  const response = request.response;
  if (request.status === 'Pending') return { head: 'Reply', text: 'No reply yet. You get an alert when it comes.', tone: 'plain dim' };
  if (request.status === 'Withdrawn') {
    const when = stamp(request.updatedAt);
    return { head: 'Withdrawn', text: `You withdrew it${when ? ` on ${when}` : ''}, before anyone answered.`, tone: 'plain dim' };
  }
  const by = response?.respondedBy
    ? {
        name: response.respondedBy.fullName,
        rest: ` · ${roleName(response.respondedBy.role)}${response.respondedAt ? ` · ${stamp(response.respondedAt)}` : ''}`
      }
    : null;
  return {
    head: `Reply · ${request.status}`,
    right: request.status === 'Approved' ? slotName(response?.replacementSlot) : '',
    text: response?.note || 'No note with the decision.',
    tone: response?.note ? '' : 'plain dim',
    by
  };
}

export default function MySlotChangeRequests({ isFinal, deadline, onToast, onPending }) {
  const [state, setState] = useState({ status: 'loading', requests: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState('All');
  const [openId, setOpenId] = useState(null);
  const [withdrawing, setWithdrawing] = useState(null);
  const sectionRef = useRef(null);
  const scrolled = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    slotChangeRequestsApi
      .mine({}, { signal: controller.signal })
      .then((data) => {
        const requests = Array.isArray(data?.requests) ? data.requests : [];
        setState({ status: 'ready', requests, error: '' });
        setOpenId((current) => (current === null ? (requests.find((r) => r.status === 'Pending')?.id ?? '') : current));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ status: 'error', requests: [], error: errorText(err) });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (scrolled.current || state.status === 'loading' || window.location.hash !== '#slot-changes') return;
    scrolled.current = true;
    sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [state.status]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const all = state.requests;
  const count = (key) => (key === 'All' ? all.length : all.filter((r) => r.status === key).length);
  const pending = count('Pending');

  useEffect(() => {
    if (state.status === 'ready') onPending?.(pending);
  }, [state.status, pending, onPending]);
  const rows = all.filter((r) => filter === 'All' || r.status === filter);
  const summary =
    state.status === 'error'
      ? 'Could not load'
      : state.status === 'loading'
        ? 'Loading'
        : all.length
          ? `${all.length} ${all.length === 1 ? 'request' : 'requests'}${pending ? ` · ${pending} pending` : ''}`
          : 'None yet';

  const withdrawn = (request, updated) => {
    setWithdrawing(null);
    setState((current) => ({
      ...current,
      requests: current.requests.map((r) =>
        r.id === request.id ? { ...r, ...(updated || {}), status: 'Withdrawn', updatedAt: updated?.updatedAt || new Date().toISOString() } : r
      )
    }));
    onToast?.(`Request withdrawn. You keep ${slotName(request.currentSlot)}.`);
    reload();
  };

  return (
    <section className="win" id="slot-changes" ref={sectionRef} aria-labelledby="msc-h">
      <div className="sect">
        <div className="shd msc-shd">
          <span className="msc-ftx">
            <h2 id="msc-h">My slot-change requests</h2>
            <span className="msc-sum">{summary}</span>
          </span>
          <span className="fright msc-right">
            <span className="mut">Ask for a change from a course in Registered courses</span>
            <Link className="btn sm" to="/advising/schedule#registered-courses">
              Registered courses →
            </Link>
          </span>
        </div>

        {state.status === 'loading' && (
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        )}

        {state.status === 'error' && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-8">
              <b className="px">Could not load your requests</b>
              <span>
                {state.error === 'The server did not respond. Check your connection and try again.'
                  ? 'The server did not respond. Your schedule is still correct.'
                  : `${state.error} Your schedule is still correct.`}
              </span>
              <div>
                <button type="button" className="btn sm" onClick={reload}>
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}

        {state.status === 'ready' && (
          <>
            {all.length > 0 && (
              <div className="row msc-bar">
                <div className="qseg" role="group" aria-label="Show">
                  {FILTERS.map((key) => {
                    const n = count(key);
                    return (
                      <button key={key} type="button" className={filter === key ? 'on' : ''} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                        {key}
                        {n > 0 && <span className="c">{n}</span>}
                      </button>
                    );
                  })}
                </div>
                <span className="sp" />
                <span className="mut">Newest first</span>
              </div>
            )}

            <div className="tbl msc-tbl">
              {rows.length > 0 && (
                <div className="th msc-grid" aria-hidden="true">
                  <span>Course · part</span>
                  <span>Slot you asked to change</span>
                  <span>Sent</span>
                  <span>Status · reply</span>
                  <span />
                </div>
              )}
              {rows.map((request) => {
                const open = openId === request.id;
                const slot = request.currentSlot;
                const right = ticketRight(request);
                const reply = replySlip(request);
                const canWithdraw = request.status === 'Pending' && !isFinal;
                const note = request.preferenceNote?.trim();
                return (
                  <div key={request.id}>
                    <button
                      type="button"
                      className={`tr msc-grid msc-row ${open ? 'on' : ''}`.trim()}
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? '' : request.id)}
                    >
                      <span>
                        <span className="nm">{request.course?.courseCode || '—'}</span>
                        <span className="sub">{[slot?.type, request.course?.courseName].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span>
                        {[slotName(slot), slotWhen(slot)].filter(Boolean).join(' · ')}
                        {slot?.room && <span className="sub">{slot.room}</span>}
                      </span>
                      <span className="msc-upd">
                        {dayMonth(request.submittedAt)}
                        <span className="sub">{request.submittedAt ? formatTime(request.submittedAt) : ''}</span>
                      </span>
                      <span className="msc-stc">
                        <span className={`chip ${TONE[request.status] || 'plain'}`}>{request.status}</span>
                        <span className="msc-nx">{statusLine(request, isFinal)}</span>
                      </span>
                      <span className="go" aria-hidden="true">
                        <i className="ic ic-up" />
                      </span>
                    </button>
                    {open && (
                      <div className="msc-det">
                        <div className="ticket msc-ticket">
                          <span className="tk-s">
                            <small>Your slot</small>
                            <b>{slot?.groupNumber ?? '—'}</b>
                            <small>{[slot?.type, slotWhen(slot)].filter(Boolean).join(' · ')}</small>
                          </span>
                          <span className="tk-x" aria-hidden="true">
                            →
                          </span>
                          <span className={`tk-s get ${right.tone}`.trim()}>
                            <small>{right.label}</small>
                            <b>{right.value}</b>
                            <small>{right.sub}</small>
                          </span>
                        </div>
                        <div className="msc-col">
                          <div className="slips">
                            <Slip head={`You wrote · ${dayMonth(request.submittedAt)}`} tone={note ? '' : 'plain dim'}>
                              {note || 'You sent it without a note.'}
                            </Slip>
                            <Slip head={reply.head} right={reply.right} by={reply.by} tone={`rep ${reply.tone}`}>
                              {reply.text}
                            </Slip>
                          </div>
                          {canWithdraw && (
                            <div className="row msc-wd">
                              <span className="mut">Nobody has answered yet, so you can still take it back.</span>
                              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setWithdrawing(request)}>
                                Withdraw request…
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {rows.length === 0 && (
                <Empty
                  action={
                    all.length === 0 ? (
                      <a className="btn sm" href="#registered-courses">
                        Registered courses →
                      </a>
                    ) : (
                      <button type="button" className="btn sm" onClick={() => setFilter('All')}>
                        Show all
                      </button>
                    )
                  }
                >
                  {all.length === 0
                    ? 'You have not asked for a slot change this term. Open a course in Registered courses to ask.'
                    : `No ${filter.toLowerCase()} requests.`}
                </Empty>
              )}
            </div>
          </>
        )}
      </div>

      {withdrawing && (
        <WithdrawSlotChangeModal
          request={withdrawing}
          deadline={deadline}
          onClose={() => setWithdrawing(null)}
          onDone={(updated) => withdrawn(withdrawing, updated)}
          onRefused={reload}
        />
      )}
    </section>
  );
}
