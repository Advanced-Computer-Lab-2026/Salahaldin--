import { useCallback, useEffect, useRef, useState } from 'react';
import Slip from '../paper/Slip.jsx';
import WithdrawSlotChangeModal from './WithdrawSlotChangeModal.jsx';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import { errorText } from '../../utils/cleanMessage.js';
import { formatTime } from '../../utils/formatDate.js';
import { dayMonth } from '../../utils/swap.js';
import { slotName, slotWhen } from '../../utils/slotChange.js';
import EmptyState from '../ui/EmptyState.jsx';
import './MySlotChangeRequests.css';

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
  const [openId, setOpenId] = useState('');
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
  const pending = all.filter((r) => r.status === 'Pending').length;

  useEffect(() => {
    if (state.status === 'ready') onPending?.(pending);
  }, [state.status, pending, onPending]);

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

  const pendingRows = all.filter((r) => r.status === 'Pending');
  const pastRows = all.filter((r) => r.status !== 'Pending');

  return (
    <section className="win" id="slot-changes" ref={sectionRef} aria-labelledby="msc-h">
      <div className="sect">
        <div className="shd msc-shd">
          <h2 id="msc-h">Slot changes</h2>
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
              <span>{`${state.error} Your schedule is still correct.`}</span>
              <div>
                <button type="button" className="btn sm" onClick={reload}>
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}

        {state.status === 'ready' && all.length === 0 && (
          <EmptyState
            title="No slot changes"
            action={
              <a className="btn" href="#registered-courses">
                Registered courses
              </a>
            }
          >
            To ask for a change, open a course in Registered courses.
          </EmptyState>
        )}

        {state.status === 'ready' &&
          pendingRows.map((request) => {
            const slot = request.currentSlot;
            const note = request.preferenceNote?.trim();
            return (
              <div key={request.id} className="msc-card">
                <div className="row wrap msc-card-h">
                  <b className="nm">{request.course?.courseCode || '—'}</b>
                  <span>{[slotName(slot), slotWhen(slot), slot?.room].filter(Boolean).join(' · ')}</span>
                  <span className={`chip ${TONE.Pending}`}>Pending</span>
                </div>
                {note && <p className="msc-note">“{note}”</p>}
                <div className="row wrap msc-wd">
                  <span className="mut u-f-1">
                    {isFinal ? 'Not answered before your schedule was processed.' : 'You get an alert when your advisor or the coordinator replies.'}
                  </span>
                  {!isFinal && (
                    <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setWithdrawing(request)}>
                      Withdraw request…
                    </button>
                  )}
                </div>
              </div>
            );
          })}

        {state.status === 'ready' && pastRows.length > 0 && (
          <div className="tbl msc-tbl">
            {pastRows.map((request) => {
              const open = openId === request.id;
              const slot = request.currentSlot;
              const reply = replySlip(request);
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
                      <span className="sub">{[slotName(slot), slotWhen(slot)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="msc-upd">{dayMonth(request.submittedAt)}</span>
                    <span>
                      <span className={`chip ${TONE[request.status] || 'plain'}`}>{request.status}</span>
                    </span>
                    <span className="msc-mark" aria-hidden="true">
                      {open ? '▾' : '▸'}
                    </span>
                  </button>
                  {open && (
                    <div className="msc-det">
                      <p className="msc-line">{statusLine(request, isFinal)}.</p>
                      <div className="slips">
                        {note && <Slip head={`You wrote · ${dayMonth(request.submittedAt)}`}>{note}</Slip>}
                        {request.status !== 'Withdrawn' && (
                          <Slip head={reply.head} right={reply.right} by={reply.by} tone={`rep ${reply.tone}`}>
                            {reply.text}
                          </Slip>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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
