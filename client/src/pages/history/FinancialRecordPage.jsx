import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { financialRecordsApi } from '../../services/financialRecordsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';
import { formatMoney } from '../../utils/extraHours.js';
import { FINANCE_VIEWERS, STATUS_CHIP, STATUS_TEXT, settlementText, shortId } from '../../utils/financialRecords.js';
import './FinancialRecordPage.css';

const first = (name) => String(name || '').split(/\s+/)[0] || 'the student';
const when = (value) => (value ? `${formatDay(value)}, ${formatTime(value)}` : '—');
const STAMP = { Paid: 'g', Refunded: 'b', Deferred: 'b', Cancelled: 'r', Failed: 'r', Pending: '' };
const HOW = { Wallet: 'Wallet payment', Gateway: 'Gateway payment' };

const DATE_LABEL = { Paid: 'Paid on', Refunded: 'Paid on', Deferred: 'Deferred on', Cancelled: 'Deferred on', Failed: 'Tried on', Pending: 'Started on' };

function attemptEvents(r, isThis) {
  const mark = isThis ? ' This record.' : '';
  const how = HOW[r.method] || 'Payment';
  const out = [];
  if (r.status === 'Failed') out.push({ at: r.createdAt, title: 'Payment failed', text: `${how} of ${formatMoney(r.amount)} failed.${mark}`, tone: 'tk-r' });
  else if (r.status === 'Pending') out.push({ at: r.createdAt, title: 'Payment started', text: `${how} of ${formatMoney(r.amount)} not finished yet.${mark}` });
  else if (r.status === 'Deferred' || r.status === 'Cancelled')
    out.push({
      at: r.createdAt,
      title: 'Deferred',
      text: `${formatMoney(r.amount)} added to ${r.installmentLabel || 'the next installment'}.${mark}`,
      tone: 'tk-g'
    });
  else out.push({ at: r.createdAt, title: 'Paid', text: `${how} of ${formatMoney(r.amount)} succeeded.${mark}`, tone: 'tk-g' });
  if (r.reversedAt) {
    const by = r.reversedBy?.fullName;
    out.push(
      r.status === 'Refunded'
        ? { at: r.reversedAt, title: 'Refunded', text: `${formatMoney(r.amount)} back to the wallet${by ? ` by ${by}` : ''}.`, tone: 'tk-g' }
        : { at: r.reversedAt, title: 'Charge cancelled', text: `${formatMoney(r.amount)} taken off the installment${by ? ` by ${by}` : ''}.`, tone: 'tk-r' }
    );
  }
  return out;
}

function timeline(record, request, attempts, wallet) {
  const others = attempts.filter((a) => String(a.id) !== String(record.id));
  const events = [...attemptEvents(record, others.length > 0), ...others.flatMap((a) => attemptEvents(a, false))];
  wallet.forEach((t) =>
    events.push({
      at: t.date,
      title: t.type === 'Credit' ? 'Into the wallet' : 'Out of the wallet',
      text: `${formatMoney(t.amount)}${t.balanceAfter != null ? ` · balance after ${formatMoney(t.balanceAfter)}` : ''}.`
    })
  );
  if (request?.respondedAt)
    events.push({
      at: request.respondedAt,
      title: request.coordinatorDecision,
      text: `${request.respondedBy?.fullName || 'The coordinator'} ${String(request.coordinatorDecision).toLowerCase()} request ${shortId(request._id)}${request.responseNote ? `: “${request.responseNote}”` : '.'}`,
      tone: request.coordinatorDecision === 'Approved' ? 'tk-g' : 'tk-r'
    });
  if (request?.createdAt)
    events.push({
      at: request.createdAt,
      title: 'Requested',
      text: `${request.requestedBy?.fullName || 'The advisor'} asked for ${request.courses?.length || 0} extra-hours course(s).`
    });
  return events.filter((e) => e.at).sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
}

function courseLines(request) {
  const costs = request?.itemizedCost || [];
  return (request?.courses || []).map((c, i) => {
    const id = String(c.course?._id || c.course);
    const cost = costs.find((x) => String(x.course?._id || x.course) === id)?.subtotal;
    return {
      key: c._id || `c${i}`,
      text: [c.course?.courseCode || 'Course', c.hours != null ? `${c.hours} h` : null, c.costType, Number.isFinite(cost) ? formatMoney(cost) : null]
        .filter(Boolean)
        .join(' · ')
    };
  });
}

function boxFor(record, request) {
  const by = record.reversedBy?.fullName ? ` by ${record.reversedBy.fullName}` : '';
  if (record.status === 'Refunded')
    return { icon: 'check', text: `Refunded to the wallet on ${formatDay(record.reversedAt)}${by}. It can’t be refunded again.` };
  if (record.status === 'Cancelled')
    return { icon: 'check', text: `The charge was cancelled on ${formatDay(record.reversedAt)}${by}. It can’t be cancelled again.` };
  if (record.status === 'Failed' || record.status === 'Pending') return { icon: 'check', text: 'Nothing to refund or cancel: this attempt took no money.' };
  if (request?.coordinatorDecision !== 'Approved') return { icon: 'warn', text: 'Only the charge of an approved request can be refunded or cancelled.' };
  return record.status === 'Paid'
    ? { icon: 'warn', text: 'Refund this payment only when its request is being cancelled. It can be refunded once.' }
    : { icon: 'warn', text: 'Cancel this charge only when its request is being cancelled. It can be cancelled once.' };
}

export default function FinancialRecordPage() {
  const { user } = useAuth();
  const viewer = FINANCE_VIEWERS[getRoleKey(user)] || FINANCE_VIEWERS.coordinator;
  const { recordId } = useParams();
  const [params] = useSearchParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [attempts, setAttempts] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const listQuery = params.get('list') || '';
  const backTo = `${viewer.base}/finance${listQuery ? `?${new URLSearchParams(listQuery).toString()}` : ''}`;

  useEffect(() => {
    const controller = new AbortController();
    setView((prev) => (prev.status === 'ready' ? prev : { status: 'loading', data: null, error: null }));
    financialRecordsApi
      .detail(recordId, { signal: controller.signal })
      .then((data) => {
        if (!data?.record) throw new Error('The server sent the record in an unexpected format, so it cannot be shown. Tell the team.');
        setView({ status: 'ready', data, error: null });
        if (data.record.requestId)
          financialRecordsApi
            .list({ requestId: data.record.requestId }, { signal: controller.signal })
            .then(setAttempts)
            .catch(() => {});
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [recordId, reloadKey]);

  const record = view.data?.record;
  const request = view.data?.request;
  const wallet = view.data?.walletTransactions || [];
  const missing = view.error && (view.error.status === 404 || view.error.status === 400);
  const canReverse = record && (record.status === 'Paid' || record.status === 'Deferred') && request?.coordinatorDecision === 'Approved';
  const isRefund = record?.status === 'Paid';
  const name = first(record?.student?.fullName);
  const amount = record ? formatMoney(record.amount) : '';

  const closeConfirm = () => {
    if (busy) return;
    setConfirming(false);
    setError('');
  };

  const reverse = async () => {
    setBusy(true);
    setError('');
    try {
      const details = await financialRecordsApi.reverse(record.id);
      const { removedFromSchedule, ...rest } = details;
      setNotice('');
      setConfirming(false);
      setView({ status: 'ready', data: rest, error: null });
      setReloadKey((k) => k + 1);
      const removed = Array.isArray(removedFromSchedule) ? removedFromSchedule.length : 0;
      const courses = removed ? ` ${removed} ${removed === 1 ? 'course was' : 'courses were'} taken off the draft schedule.` : '';
      setToast(isRefund ? `${amount} refunded to ${name}’s wallet.${courses}` : `The ${amount} charge was cancelled.${courses}`);
    } catch (err) {
      if (err.status === 409 || err.status === 404) {
        setConfirming(false);
        setNotice(cleanMessage(err.message));
        setReloadKey((k) => k + 1);
      } else {
        setError(cleanMessage(err.message));
      }
    } finally {
      setBusy(false);
    }
  };

  const box = record ? boxFor(record, request) : null;
  const events = record ? timeline(record, request, attempts, wallet) : [];
  const reference = record && (record.transactionReference || record.deferredChargeReference);

  return (
    <Shell
      path={[viewer.segment, 'HISTORY_AND_FINANCE', 'FINANCIAL_RECORDS', reference || 'RECORD']}
      backTo={backTo}
      help="One payment attempt or deferred charge, the request it settles, and everything that happened to it."
    >
      <PageHead
        title="Financial record"
        chip={record && <span className={`chip ${STATUS_CHIP[record.status] || ''}`.trim()}>{STATUS_TEXT[record.status] || record.status}</span>}
        actions={
          canReverse ? (
            <button type="button" className="btn pri" aria-haspopup="dialog" onClick={() => setConfirming(true)}>
              {isRefund ? 'Refund to wallet…' : 'Cancel the charge…'}
            </button>
          ) : undefined
        }
        subtitle={
          record
            ? [record.student?.fullName || 'Student no longer exists', record.student?.studentId, reference].filter(Boolean).join(' · ')
            : 'One extra-hours payment attempt or deferred charge.'
        }
        box={
          box && (
            <NextBox turn={false} icon={box.icon}>
              {box.text}
            </NextBox>
          )
        }
      />

      {view.status === 'loading' && (
        <p className="px" role="status">
          Loading the record
          <span className="cur" />
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">{missing ? 'Could not open this record' : 'Could not load the record'}</b>
            <span>
              {missing
                ? view.error.status === 404
                  ? 'This record no longer exists, or the link is wrong.'
                  : 'This link does not point to a financial record.'
                : cleanMessage(view.error.message)}
            </span>
            <div>
              {missing ? (
                <Link className="btn sm" to={backTo}>
                  Back to the records
                </Link>
              ) : (
                <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="alert info" role="status">
          <i className="ic ic-clock lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">The record changed while you were reading</b>
            <span>{/[.!?]$/.test(notice) ? notice : `${notice}.`} Nothing was refunded or cancelled. The page now shows the record as it is.</span>
          </div>
        </div>
      )}

      {view.status === 'ready' && (
        <section className="win" aria-label="Financial record">
          <div className="fr-sect">
            <div className="fr-grid">
              <div className="receipt fr-slip">
                <div className="fr-amt">
                  <span className="cf-k">Amount</span>
                  <b>{amount}</b>
                  <span className={`stmp ${STAMP[record.status] || ''}`.trim()}>{STATUS_TEXT[record.status] || record.status}</span>
                </div>
                <div className="fr-r">
                  <span className="cf-k">Student</span>
                  <span>
                    {record.student ? [record.student.fullName, record.student.studentId].filter(Boolean).join(' · ') : 'Student no longer exists'}
                    {record.student?.gucEmail && <span className="sub">{record.student.gucEmail}</span>}
                  </span>
                </div>
                <div className="fr-r">
                  <span className="cf-k">Settlement</span>
                  <span>{settlementText(record)}</span>
                </div>
                <div className="fr-r">
                  <span className="cf-k">Reference</span>
                  <span className="fr-mono">{reference || 'None yet'}</span>
                </div>
                <div className="fr-r">
                  <span className="cf-k">{DATE_LABEL[record.status] || 'Date'}</span>
                  <span>
                    {when(record.createdAt)}
                    {record.updatedAt && record.updatedAt !== record.createdAt && <span className="sub">Last updated {when(record.updatedAt)}</span>}
                  </span>
                </div>
                <div className="fr-r">
                  <span className="cf-k">Request</span>
                  {request ? (
                    <span>
                      {viewer.requestTo ? <Link to={viewer.requestTo(request._id)}>{shortId(request._id)}</Link> : shortId(request._id)}
                      {courseLines(request).map((c) => (
                        <span key={c.key} className="sub">
                          {c.text}
                        </span>
                      ))}
                      <span className="sub">
                        {request.coordinatorDecision}
                        {request.respondedBy ? ` by ${request.respondedBy.fullName}` : ''}
                        {request.respondedAt ? `, ${formatDay(request.respondedAt)}` : ''}
                        {request.settlementStatus ? ` · ${request.settlementStatus}` : ''}
                      </span>
                      <span className="sub">Total {formatMoney(request.totalCost)}</span>
                    </span>
                  ) : (
                    <span className="mut">The request no longer exists.</span>
                  )}
                </div>
              </div>
              <div>
                <div className="shd">
                  <h2>Attempts and changes</h2>
                </div>
                {events.length ? (
                  <div className="tl">
                    {events.map((e, i) => (
                      <div key={`${e.title}-${e.at}-${i}`} className={[i === 0 && 'on', e.tone].filter(Boolean).join(' ') || undefined}>
                        <b>{e.title}</b>
                        <span>{e.text}</span>
                        <span className="when">{when(e.at)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mut u-m-0">Nothing has happened to this record yet.</p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {confirming && record && (
        <Modal title={isRefund ? `Refund ${amount} to ${name}’s wallet?` : `Cancel the ${amount} charge?`} icon="coin" onClose={closeConfirm} busy={busy}>
          <span>
            {isRefund
              ? 'The money goes back to their wallet now. The request’s extra hours are revoked and its courses come off a draft schedule. A paid amount can only be refunded once.'
              : `It comes off ${record.installmentLabel || 'the next installment'}, and nothing goes to the wallet since nothing was paid. The request’s extra hours are revoked and its courses come off a draft schedule. A charge can only be cancelled once.`}
          </span>
          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-4">
                <b className="px">{isRefund ? 'Not refunded' : 'Not cancelled'}</b>
                <span>{error}</span>
              </div>
            </div>
          )}
          <div className="row fr-mgo">
            <button type="button" className="btn" onClick={closeConfirm} disabled={busy} data-autofocus>
              Go back
            </button>
            <button type="button" className="btn pri" onClick={reverse} disabled={busy}>
              {busy ? 'Working…' : error ? 'Try again' : isRefund ? 'Refund' : 'Cancel the charge'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
