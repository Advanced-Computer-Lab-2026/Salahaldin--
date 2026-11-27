import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Stamp from '../../components/paper/Stamp.jsx';
import Receipt from '../../components/paper/Receipt.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { extraHoursRequestsApi } from '../../services/requestsApi.js';
import { walletApi } from '../../services/walletApi.js';
import { formatMoney, normalizeExtraHoursDetail, normalizeSettlements, paymentStage, settlementOf } from '../../utils/extraHours.js';
import { normalizeWallet, requestNumber } from '../../utils/wallet.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDate, formatDateTime, formatTime } from '../../utils/formatDate.js';
import { saveFile } from '../../utils/saveFile.js';
import ExtraHoursStatusHistory from '../../components/requests/ExtraHoursStatusHistory.jsx';
import './ExtraHoursPayment.css';

const LIST = '/advising/extra-hours';
const POLL_MS = 5000;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const notBuiltYet = (err) => err?.status === 501;

const COST_COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1fr)',
    render: (c) => (
      <>
        <b className="u-fw-400">{c.code}</b>
        <span className="sub">{c.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '70px', render: (c) => c.hours ?? '—' },
  { key: 'type', header: 'Cost type', width: '110px', render: (c) => c.costType || '—' },
  { key: 'rate', header: 'Price per hour', width: '130px', render: (c) => formatMoney(c.rate) },
  { key: 'subtotal', header: 'Subtotal', width: '120px', render: (c) => formatMoney(c.subtotal) }
];

function ServerAlert({ error, title }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-6">
        <b className="px">{notBuiltYet(error) ? "Paying isn't available yet" : title}</b>
        <span>
          {notBuiltYet(error)
            ? "The server can't take extra-hours payments yet. Nothing was charged and your choice wasn't saved. Try again later."
            : `${cleanMessage(error.message)} Nothing was charged.`}
        </span>
      </div>
    </div>
  );
}

export default function ExtraHoursPaymentPage() {
  const { user } = useAuth();
  const { requestId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [cameFromApp] = useState(location.key !== 'default');
  const [view, setView] = useState({ status: 'loading', request: null, settlements: [], error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [wallet, setWallet] = useState({ status: 'loading', balance: null });
  const [walletKey, setWalletKey] = useState(0);
  const [option, setOption] = useState('');
  const [method, setMethod] = useState('');
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [pageError, setPageError] = useState(null);
  const [chooseAgain, setChooseAgain] = useState(false);
  const [downloadError, setDownloadError] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [checkedAt, setCheckedAt] = useState(null);
  const [toast, setToast] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => (current.status === 'ready' ? current : { status: 'loading', request: null, settlements: [], error: null }));
    extraHoursRequestsApi
      .get(requestId, { signal: controller.signal })
      .then((data) => {
        const raw = data?.request ?? data;
        setView({ status: 'ready', request: normalizeExtraHoursDetail(data), settlements: normalizeSettlements(raw?.settlements), error: null });
        setCheckedAt(new Date());
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', request: null, settlements: [], error: err });
      });
    return () => controller.abort();
  }, [requestId, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    walletApi
      .mine({ signal: controller.signal })
      .then((data) => setWallet({ status: 'ready', balance: normalizeWallet(data).balance }))
      .catch((err) => {
        if (err.name !== 'AbortError') setWallet({ status: 'error', balance: null });
      });
    return () => controller.abort();
  }, [walletKey]);

  const request = view.request;
  const settlements = view.settlements;
  const baseStage = request ? paymentStage(request, settlements) : null;
  const stage = baseStage === 'retry' && chooseAgain ? 'choose' : baseStage;

  useEffect(() => {
    if (stage !== 'waiting') return undefined;
    const timer = setInterval(() => setReloadKey((key) => key + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [stage]);

  useEffect(() => {
    if (!request) return;
    setOption((current) => current || (request.option === 'Next Installment' ? 'Next Installment' : ''));
  }, [request]);

  const total = request?.total ?? null;
  const balance = wallet.balance;
  const short = wallet.status === 'ready' && Number.isFinite(total) && balance < total;
  const walletUsable = wallet.status === 'ready' && !short;
  const chosenMethod = method === 'Wallet' && !walletUsable ? '' : method;
  const attempts = useMemo(() => settlements.filter((a) => a.method !== 'Deferred'), [settlements]);
  const latest = attempts[0];
  const student = { fullName: user?.fullName, studentId: user?.studentId };
  const courses = request ? request.courses.map((c) => c.code).join(', ') : '';
  const hoursText = request ? `${courses} and ${plural(request.hours, 'hour', 'hours')}` : '';

  const goLabel =
    option === 'Next Installment'
      ? 'Add to my installment'
      : option === 'Pay Now' && chosenMethod === 'Wallet'
        ? `Pay ${formatMoney(total)} from my wallet`
        : option === 'Pay Now' && chosenMethod === 'Gateway'
          ? 'Go to the payment gateway'
          : 'Continue';
  const canGo = option === 'Next Installment' || (option === 'Pay Now' && Boolean(chosenMethod));

  const openConfirm = () => {
    setModalError(null);
    setConfirming(option === 'Next Installment' ? 'defer' : chosenMethod === 'Wallet' ? 'wallet' : 'gateway');
  };

  const closeConfirm = () => {
    if (busy) return;
    setConfirming(null);
    setModalError(null);
  };

  const refresh = () => {
    setReloadKey((key) => key + 1);
    setWalletKey((key) => key + 1);
  };

  const settle = async () => {
    const kind = confirming;
    const wanted = kind === 'defer' ? 'Next Installment' : 'Pay Now';
    setBusy(true);
    setModalError(null);
    try {
      if (request.option !== wanted) await extraHoursRequestsApi.choosePayment(requestId, wanted);
      const result =
        kind === 'defer' ? await extraHoursRequestsApi.defer(requestId) : await extraHoursRequestsApi.pay(requestId, kind === 'wallet' ? 'Wallet' : 'Gateway');
      if (result?.redirectUrl) {
        window.location.assign(result.redirectUrl);
        return;
      }
      setBusy(false);
      setConfirming(null);
      setChooseAgain(false);
      setToast(
        kind === 'defer'
          ? `Added ${formatMoney(total)} to your next installment. ${courses} is on your schedule.`
          : kind === 'wallet'
            ? `Paid ${formatMoney(total)} from your wallet. ${courses} is on your schedule.`
            : 'Payment sent. The page shows the result as soon as the gateway answers.'
      );
      refresh();
    } catch (err) {
      setBusy(false);
      setModalError(err);
      if (err.status === 409 || err.status === 404) refresh();
    }
  };

  const retryCard = async () => {
    setBusy(true);
    setPageError(null);
    try {
      const result = await extraHoursRequestsApi.retry(requestId);
      if (result?.redirectUrl) {
        window.location.assign(result.redirectUrl);
        return;
      }
      setBusy(false);
      refresh();
    } catch (err) {
      setBusy(false);
      setPageError(err);
      if (err.status === 409 || err.status === 404) refresh();
    }
  };

  const download = async (kind) => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const blob = await extraHoursRequestsApi.receipt(requestId);
      saveFile(blob, `${kind === 'paid' ? 'receipt' : 'deferred-payment-confirmation'}-${requestNumber(requestId)}.pdf`);
    } catch (err) {
      setDownloadError(err);
    } finally {
      setDownloading(false);
    }
  };

  const hoursState =
    stage === 'paid' || stage === 'deferred'
      ? { text: `Added · ${hoursText}`, tone: 'green' }
      : stage === 'refunded' || stage === 'cancelled'
        ? { text: 'Taken off your schedule', tone: '' }
        : { text: 'Not yet: added after you settle', tone: '' };
  // After the choice (N6): the receipt or the explanation says it all.
  const settled = stage === 'paid' || stage === 'deferred' || stage === 'refunded' || stage === 'cancelled';
  const historyToggle = (
    <button type="button" className="ehp-tg" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
      {showHistory ? 'Hide status history' : 'Show status history'}
    </button>
  );
  const statusText = request ? request.status || 'Awaiting Payment Choice' : '–';

  const notApproved = view.status === 'error' && view.error.status === 409;
  const missing = view.status === 'error' && (view.error.status === 404 || view.error.status === 400 || view.error.status === 403);

  return (
    <Shell
      path={['ADVISING_STUDENT', 'WALLET', 'EXTRA_HOURS', 'REQUEST']}
      backTo={LIST}
      onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}
      help="Pick how to settle first. Nothing is charged until you confirm."
    >
      <PageHead
        title={request ? (stage === 'choose' ? 'Settle extra hours' : `Extra hours #${requestNumber(request.id)}`) : 'Extra hours'}
        chip={request ? <span className={statusChipClass(statusText)}>{statusText}</span> : null}
        subtitle={
          request && settled
            ? `Asked for by ${request.advisor?.fullName || 'your advisor'}, your advisor`
            : request
            ? [
                courses || 'No courses',
                plural(request.hours, 'hour', 'hours'),
                request.total != null ? formatMoney(request.total) : null,
                request.respondedAt ? `approved ${formatDate(request.respondedAt)} by ${request.respondedBy?.fullName || 'the coordinator'}` : null,
                `asked for by ${request.advisor?.fullName || 'your advisor'}`,
                hoursState.text
              ]
                .filter(Boolean)
                .join(' · ') + (stage === 'choose' ? ' · nothing is charged until you confirm' : '')
            : 'An extra-hours request the coordinator approved for you'
        }
        box={
          request ? (
            stage === 'choose' ? (
              <NextBox turn>pay now, or add it to your next installment.</NextBox>
            ) : stage === 'retry' ? (
              <NextBox turn>pay again, or add it to your next installment.</NextBox>
            ) : stage === 'waiting' ? (
              <NextBox turn={false}>Waiting for the payment gateway. Don’t pay again.</NextBox>
            ) : null
          ) : null
        }
      />

      {view.status === 'loading' && (
        <p className="px" role="status">
          Loading the request
          <span className="cur u-ml-8" />
        </p>
      )}

      {view.status === 'error' && (
        <div className={`alert ${notApproved ? 'info' : ''}`.trim()} role={notApproved ? 'status' : 'alert'}>
          <i className={`ic ic-${notApproved ? 'clock' : 'warn'} lg`} aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">{notApproved ? "This request isn't approved yet" : missing ? 'Extra-hours request not found' : 'Could not load the request'}</b>
            <span>
              {notApproved
                ? "You can pay once the Coordinator approves it. You'll get an alert when they decide."
                : missing
                  ? 'The link may be wrong, or the request belongs to another student.'
                  : cleanMessage(view.error.message)}
            </span>
            <div className="row u-gap-10">
              {!notApproved && !missing && (
                <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                  Try again
                </button>
              )}
              <Link className="btn sm" to={LIST}>
                Back to extra hours
              </Link>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && stage === 'choose' && (
        <div className="ehp-split">
          <section className="win ehp-win" aria-label="Courses and cost">
            <div className="shd">
              <h2>Courses and cost</h2>
            </div>
            <DataTable
              label="Courses and their cost"
              className="ehp-cost"
              columns={COST_COLUMNS}
              rows={request.courses}
              getRowKey={(c) => c.key}
              emptyTitle="No courses"
              emptyMessage="This request has no courses."
            />
            <div className="ehp-total">
              <span className="lbl">Total · {plural(request.hours, 'hour', 'hours')}</span>
              <b>{formatMoney(total)}</b>
            </div>
            <div className="rc-sign">
              <span>
                <span className="cf-k">Requested by</span>
                <span className="sig">{request.advisor?.fullName || 'Your advisor'}</span>
              </span>
              <span>
                <span className="cf-k">Approved by</span>
                <span className="sig">{request.respondedBy?.fullName || 'The coordinator'}</span>
              </span>
              <span className="rc-n">
                {[request.respondedAt ? formatDateTime(request.respondedAt) : null, request.note ? `“${request.note}”` : null].filter(Boolean).join(' · ')}
              </span>
              <Stamp status="Approved">Approved</Stamp>
            </div>
          </section>

          <section className="win ehp-pane" aria-labelledby="ehp-how">
            <div className="shd">
              <h2 id="ehp-how">How do you want to settle?</h2>
            </div>
            <div className="col ehp-pb" role="radiogroup" aria-labelledby="ehp-how">
              {[
                {
                  key: 'wallet',
                  title: 'Pay now · my wallet',
                  text:
                    wallet.status === 'ready'
                      ? short
                        ? `Balance ${formatMoney(balance)}. Not enough for ${formatMoney(total)}.`
                        : `Balance ${formatMoney(balance)} → ${formatMoney(balance - total)} after.`
                      : wallet.status === 'loading'
                        ? 'Loading your balance…'
                        : 'Your balance could not be loaded.',
                  disabled: !walletUsable
                },
                { key: 'card', title: 'Pay now · card', text: 'Opens the payment gateway (sandbox). Card details never reach this site.' },
                {
                  key: 'defer',
                  title: 'Add to my next installment',
                  text: `The hours become active now; ${formatMoney(total)} is added to your next university installment.`
                }
              ].map((o) => {
                const on =
                  (o.key === 'defer' && option === 'Next Installment') ||
                  (option === 'Pay Now' && ((o.key === 'wallet' && chosenMethod === 'Wallet') || (o.key === 'card' && chosenMethod === 'Gateway')));
                return (
                  <button
                    key={o.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={o.disabled}
                    className={`radio ${on ? 'on' : ''}`.trim()}
                    onClick={() => {
                      setPageError(null);
                      if (o.key === 'defer') setOption('Next Installment');
                      else {
                        setOption('Pay Now');
                        setMethod(o.key === 'wallet' ? 'Wallet' : 'Gateway');
                      }
                    }}
                  >
                    <span className="dot" aria-hidden="true" />
                    <span>
                      <b>{o.title}</b>
                      {o.text}
                    </span>
                  </button>
                );
              })}
              {wallet.status === 'error' && (
                <div>
                  <button type="button" className="btn sm" onClick={() => setWalletKey((key) => key + 1)}>
                    Load my balance again
                  </button>
                </div>
              )}
              {pageError && <ServerAlert error={pageError} title="Could not continue" />}
              <div className="row ehp-go">
                {chooseAgain && (
                  <button type="button" className="btn" onClick={() => setChooseAgain(false)}>
                    Back to my attempts
                  </button>
                )}
                <span className="sp" />
                {!canGo && (
                  <span className="why" id="ehp-go-why">
                    Choose one way to settle
                  </span>
                )}
                <button
                  type="button"
                  className="btn pri"
                  disabled={!canGo}
                  aria-describedby={canGo ? undefined : 'ehp-go-why'}
                  aria-haspopup="dialog"
                  onClick={openConfirm}
                >
                  {canGo ? `${goLabel}…` : 'Continue'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {view.status === 'ready' && stage !== 'choose' && (
        <div className={settled ? 'col ehp-done' : 'ehp-split'}>
          <section className="win ehp-win" aria-label="Settlement">
            {(stage === 'waiting' || stage === 'retry') && (
              <div className="stk">
                <div className="rcp nosig att">
                  <div className="rcp-h">
                    <span>{latest?.method === 'Wallet' ? 'Wallet payment' : 'Card payment'}</span>
                    <span>Attempt {attempts.length || 1}</span>
                  </div>
                  {[
                    ['Amount', formatMoney(latest?.amount ?? total)],
                    ['Method', latest?.method === 'Wallet' ? 'Wallet' : 'Card · payment gateway'],
                    ['Reference', latest?.transactionReference || '—'],
                    ['Started', latest?.createdAt ? formatDateTime(latest.createdAt) : '—'],
                    [
                      'Result',
                      stage === 'waiting'
                        ? 'Waiting for the gateway'
                        : latest?.status === 'Cancelled'
                          ? 'Cancelled on the gateway page · nothing charged'
                          : 'Declined · nothing charged'
                    ]
                  ].map(([k, v]) => (
                    <div key={k} className="rl">
                      <span className="k">{k}</span>
                      <span className="ld" />
                      <span className="v">{v}</span>
                    </div>
                  ))}
                  {stage === 'waiting' ? (
                    <Stamp drop tone="a">
                      Processing
                    </Stamp>
                  ) : (
                    <Stamp drop status="Declined">
                      {latest?.status === 'Cancelled' ? 'Cancelled' : 'Declined'}
                    </Stamp>
                  )}
                </div>

                {stage === 'waiting' && (
                  <div className="ehp-ckl">
                    <div className="ehp-ckl-h">While you wait</div>
                    <div className="ehp-ck">
                      <i className="d">•</i>
                      <span>The gateway page opened in this tab; finish or cancel it there</span>
                    </div>
                    <div className="ehp-ck">
                      <i className="n">✕</i>
                      <span>Don’t start a second payment: none can start while this one is open</span>
                    </div>
                    <div className="ehp-ck">
                      <i className="y">✓</i>
                      <span>This page checks again every few seconds</span>
                    </div>
                    <div className="ehp-ck ft">
                      <span>Nothing is charged twice. If the card is charged, the hours turn on at once.</span>
                    </div>
                  </div>
                )}

                {stage === 'retry' && (
                  <div className="why ehp-blk">
                    <span>
                      <b>{latest?.status === 'Cancelled' ? 'You cancelled the card payment' : 'Your bank declined the card'}</b>
                      Your {plural(request.hours, 'extra hour', 'extra hours')} stay off until you pay, or until you add them to your next installment.
                    </span>
                  </div>
                )}
                {pageError && <ServerAlert error={pageError} title="Could not open the gateway" />}

                <div className="ehp-foot">
                  {stage === 'waiting' ? (
                    <>
                      <span className="mut">{checkedAt ? `Last checked ${formatTime(checkedAt)}` : ''}</span>
                      <span className="sp" />
                      <button type="button" className="btn" onClick={refresh}>
                        Check again
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn" onClick={() => setChooseAgain(true)} disabled={busy}>
                        Choose another way
                      </button>
                      <span className="sp" />
                      <button
                        type="button"
                        className="btn"
                        aria-haspopup="dialog"
                        disabled={busy}
                        onClick={() => {
                          setOption('Next Installment');
                          setModalError(null);
                          setConfirming('defer');
                        }}
                      >
                        Add to next installment…
                      </button>
                      <button type="button" className="btn pri" onClick={retryCard} disabled={busy}>
                        {busy ? 'Opening the gateway…' : 'Pay again…'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {(stage === 'paid' || stage === 'deferred') && (
              <div className="stk">
                <Receipt
                  title={stage === 'paid' ? 'Payment receipt' : 'Deferred-payment confirmation'}
                  number={`No. ${requestNumber(request.id)}`}
                  rows={
                    stage === 'paid'
                      ? [
                          ['Extra hours', `${courses} · ${plural(request.hours, 'hour', 'hours')}`],
                          ['Amount paid', formatMoney(settlementOf(settlements, 'Paid')?.amount ?? total)],
                          ['Method', settlementOf(settlements, 'Paid')?.method === 'Wallet' ? 'Wallet' : 'Card (payment gateway)'],
                          ['Transaction ref.', settlementOf(settlements, 'Paid')?.transactionReference || '—'],
                          ['Paid on', settlementOf(settlements, 'Paid')?.createdAt ? formatDateTime(settlementOf(settlements, 'Paid').createdAt) : '—']
                        ]
                      : [
                          ['Extra hours', `${courses} · ${plural(request.hours, 'hour', 'hours')}`],
                          ['Amount due', formatMoney(total)],
                          [
                            'Added to',
                            [
                              settlementOf(settlements, 'Deferred')?.installmentLabel || 'Your next installment',
                              settlementOf(settlements, 'Deferred')?.dueDate ? `due ${formatDate(settlementOf(settlements, 'Deferred').dueDate)}` : null
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          ],
                          ['Deferred charge', settlementOf(settlements, 'Deferred')?.deferredChargeReference || '—'],
                          [
                            'Confirmed on',
                            settlementOf(settlements, 'Deferred')?.createdAt ? formatDateTime(settlementOf(settlements, 'Deferred').createdAt) : '—'
                          ]
                        ]
                  }
                  signature={{
                    name: request.respondedBy?.fullName || 'The coordinator',
                    role: `Approved by the coordinator${request.respondedAt ? ` · ${formatDate(request.respondedAt)}` : ''}`
                  }}
                  stamp={{ status: stage === 'paid' ? 'Paid' : 'Deferred', text: stage === 'paid' ? 'Paid' : 'Deferred' }}
                />
                {downloadError && (
                  <div className="alert" role="alert">
                    <i className="ic ic-warn lg" aria-hidden="true" />
                    <span>
                      Could not download it. {notBuiltYet(downloadError) ? 'The server can’t make the PDF yet.' : cleanMessage(downloadError.message)}
                    </span>
                  </div>
                )}
                <div className="ehp-foot">
                  {historyToggle}
                  {stage === 'deferred' && <span className="mut">Not a receipt: nothing has been paid yet.</span>}
                  <span className="sp" />
                  <button type="button" className="btn" onClick={() => download(stage)} disabled={downloading}>
                    {downloading ? 'Downloading…' : stage === 'paid' ? 'Download receipt' : 'Download confirmation'}
                  </button>
                </div>
              </div>
            )}

            {(stage === 'refunded' || stage === 'cancelled') && (
              <div className="stk">
                <div className="why info">
                  <span>
                    <b>{stage === 'refunded' ? 'Refunded to your wallet' : 'Taken off your installment'}</b>{' '}
                    {stage === 'refunded'
                      ? `The coordinator cancelled this request. ${formatMoney(total)} went back to your wallet and ${courses} was taken off your schedule. Nothing to pay.`
                      : `The coordinator cancelled this request. ${formatMoney(total)} was removed from your next installment and ${courses} was taken off your schedule. Your wallet wasn’t touched.`}
                  </span>
                </div>
                <div className="ehp-foot">
                  {historyToggle}
                  <span className="sp" />
                  {stage === 'refunded' && (
                    <Link className="btn" to="/advising/wallet">
                      My wallet →
                    </Link>
                  )}
                </div>
              </div>
            )}
          </section>
          {settled ? (
            showHistory && <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} />
          ) : (
            <aside className="ehp-pane">
              <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} />
            </aside>
          )}
        </div>
      )}

      {confirming && request && (
        <Modal
          title={
            confirming === 'defer'
              ? `Add ${formatMoney(total)} to my next installment?`
              : confirming === 'wallet'
                ? `Pay ${formatMoney(total)} from my wallet?`
                : `Pay ${formatMoney(total)} by card?`
          }
          icon="warn"
          onClose={closeConfirm}
          busy={busy}
        >
          <dl className="dl">
            <dt>Amount</dt>
            <dd>{formatMoney(total)}</dd>
            {confirming === 'wallet' && (
              <>
                <dt>From</dt>
                <dd>Your wallet</dd>
                <dt>Balance now</dt>
                <dd>{formatMoney(balance)}</dd>
                <dt>Balance after</dt>
                <dd>{formatMoney(balance - total)}</dd>
              </>
            )}
            {confirming === 'gateway' && (
              <>
                <dt>Paid on</dt>
                <dd>The payment gateway's page (sandbox)</dd>
              </>
            )}
            {confirming === 'defer' && (
              <>
                <dt>Added to</dt>
                <dd>Your next university installment</dd>
                <dt>Charged now</dt>
                <dd>Nothing</dd>
              </>
            )}
          </dl>
          <span>
            {confirming === 'defer'
              ? `${hoursText} are added to your schedule now. The amount isn't taken from your wallet or a card.`
              : confirming === 'wallet'
                ? `${hoursText} are added to your schedule as soon as the payment goes through. You get a receipt with the transaction reference.`
                : `You leave CAMPUS/OS to enter your card on the gateway's page, then come back here. ${hoursText} are added only after the payment goes through.`}
          </span>
          {modalError && <ServerAlert error={modalError} title={confirming === 'defer' ? 'Could not add it to your installment' : 'Could not pay'} />}
          <div className="row u-gap-12">
            <button type="button" className="btn" onClick={closeConfirm} disabled={busy} data-autofocus>
              {modalError ? 'Close' : 'Go back'}
            </button>
            <span className="sp" />
            {!modalError && (
              <button type="button" className="btn pri" onClick={settle} disabled={busy}>
                {busy
                  ? 'Working…'
                  : confirming === 'defer'
                    ? `Add ${formatMoney(total)} to my installment`
                    : confirming === 'wallet'
                      ? `Pay ${formatMoney(total)}`
                      : 'Go to the gateway'}
              </button>
            )}
          </div>
        </Modal>
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
