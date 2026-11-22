import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { LoadingWindow } from '../../components/requests/RequestParts.jsx';
import SettlementSlip from './SettlementSlip.jsx';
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
        <b style={{ fontWeight: 400 }}>{c.code}</b>
        <span className="sub">{c.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '70px', render: (c) => c.hours ?? '—' },
  { key: 'type', header: 'Cost type', width: '110px', render: (c) => c.costType || '—' },
  { key: 'rate', header: 'Price per hour', width: '130px', render: (c) => formatMoney(c.rate) },
  { key: 'subtotal', header: 'Subtotal', width: '120px', render: (c) => formatMoney(c.subtotal) }
];

const ATTEMPT_RESULT = {
  Failed: 'the payment did not go through',
  Cancelled: 'cancelled on the gateway page',
  Pending: 'waiting for the gateway',
  Paid: 'paid'
};

const ATTEMPT_COLUMNS = [
  { key: 'when', header: 'When', width: '200px', render: (a) => (a.createdAt ? formatDateTime(a.createdAt) : '—') },
  { key: 'method', header: 'Method', width: '110px', render: (a) => (a.method === 'Wallet' ? 'Wallet' : 'Card') },
  {
    key: 'result',
    header: 'Result',
    width: 'minmax(0, 1fr)',
    render: (a) => (
      <span className="row ehp-result">
        <span className={statusChipClass(a.status)}>{a.status}</span>
        <span>{ATTEMPT_RESULT[a.status] || ''}</span>
      </span>
    )
  },
  { key: 'ref', header: 'Reference', width: '150px', render: (a) => a.transactionReference || '—' }
];

function Steps({ stage, option }) {
  const deferring = stage === 'deferred' || option === 'Next Installment';
  const current = stage === 'choose' ? 1 : stage === 'waiting' || stage === 'retry' ? 2 : 3;
  const done = stage === 'paid' || stage === 'deferred';
  const labels = ['Choose how to settle', deferring ? 'Confirm the installment' : 'Pay', deferring ? 'Confirmation' : 'Receipt'];
  return (
    <ol className="steps ehp-steps" aria-label="Settlement steps">
      {labels.map((label, index) => {
        const n = index + 1;
        const cls = n < current || (done && n === 3) ? 'done' : n === current ? 'cur' : '';
        return (
          <li key={label} className={`st ${cls}`.trim()} aria-current={cls === 'cur' ? 'step' : undefined}>
            <span className="dot">{n}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

function Option({ name, value, checked, disabled, onChange, title, amount, points, describedBy }) {
  return (
    <label className={`ehp-opt ${checked ? 'on' : ''} ${disabled ? 'off' : ''}`.trim()}>
      <span className="ehp-opt-h">
        <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} aria-describedby={describedBy} />
        <b>{title}</b>
      </span>
      <span className="ehp-amt">{amount}</span>
      <ul id={describedBy}>
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </label>
  );
}

function ServerAlert({ error, title }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 6 }}>
        <b className="px">{notBuiltYet(error) ? "Paying isn't available yet" : title}</b>
        <span>
          {notBuiltYet(error)
            ? "The server can't take extra-hours payments yet. Nothing was charged and your choice wasn't saved. Try again later."
            : `${error.message} Nothing was charged.`}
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
  const goHint = !option
    ? 'Pick one option. Nothing is saved or charged until you confirm.'
    : option === 'Pay Now' && !chosenMethod
      ? 'Pick how to pay.'
      : 'You confirm on the next window.';

  const pickOption = (value) => {
    setOption(value);
    setPageError(null);
    if (value === 'Pay Now' && !method) setMethod(walletUsable ? 'Wallet' : 'Gateway');
  };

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
      const result = kind === 'defer' ? await extraHoursRequestsApi.defer(requestId) : await extraHoursRequestsApi.pay(requestId, kind === 'wallet' ? 'Wallet' : 'Gateway');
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
  const statusText = request ? request.status || 'Awaiting Payment Choice' : '–';

  const notApproved = view.status === 'error' && view.error.status === 409;
  const missing = view.status === 'error' && (view.error.status === 404 || view.error.status === 400 || view.error.status === 403);

  return (
    <Shell
      path={['ADVISING_STUDENT', 'WALLET', 'EXTRA_HOURS', 'REQUEST']}
      backTo={LIST}
      onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}
      tip="Pick how to settle first. Nothing is charged until you confirm."
      keybar={[
        { label: 'ROLE', value: 'Advising Student' },
        { label: 'WALLET', value: wallet.status === 'ready' ? formatMoney(balance) : '–' },
        { label: 'REQUEST', value: request ? `#${requestNumber(request.id)} · ${statusText}` : '–' }
      ]}
    >
      <PageHead
        title={request ? `Extra hours · ${courses || 'no courses'}` : 'Extra hours'}
        subtitle={
          request
            ? `Request #${requestNumber(request.id)} · asked for by ${request.advisor?.fullName || 'your advisor'} · approved by ${
                request.respondedBy?.fullName || 'the Coordinator'
              }${request.respondedAt ? ` on ${formatDate(request.respondedAt)}` : ''}`
            : 'An extra-hours request the Coordinator approved for you.'
        }
      />

      {view.status === 'loading' && <LoadingWindow title="EXTRA_HOURS_REQUEST.DB" text="Loading the request" />}

      {view.status === 'error' && (
        <div className={`alert ${notApproved ? 'info' : ''}`.trim()} role={notApproved ? 'status' : 'alert'}>
          <i className={`ic ic-${notApproved ? 'clock' : 'warn'} lg`} aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">{notApproved ? "This request isn't approved yet" : missing ? 'Extra-hours request not found' : 'Could not load the request'}</b>
            <span>
              {notApproved
                ? "You can pay once the Coordinator approves it. You'll get an alert when they decide."
                : missing
                  ? 'The link may be wrong, or the request belongs to another student.'
                  : view.error.message}
            </span>
            <div className="row" style={{ gap: 10 }}>
              {!notApproved && !missing && (
                <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Try again
                </button>
              )}
              <Link className="btn sm" to={LIST}>
                <i className="ic ic-left" aria-hidden="true" />
                Back to extra hours
              </Link>
            </div>
          </div>
        </div>
      )}

      {view.status === 'ready' && (
        <>
          <div className="row ehp-chips">
            <span className="lbl">Settlement</span>
            <span className={statusChipClass(statusText)}>{statusText}</span>
            <span className="lbl">Hours on your schedule</span>
            <span className={`chip ${hoursState.tone}`.trim()}>{hoursState.text}</span>
          </div>

          {stage !== 'refunded' && stage !== 'cancelled' && <Steps stage={stage} option={option} />}

          <div className="ehp-top">
            <Window title="COURSES_AND_COST" icon="coin" footer={<span>{plural(request.courses.length, 'course', 'courses')} · {plural(request.hours, 'credit hour', 'credit hours')}</span>}>
              <div className="col" style={{ gap: 12 }}>
                <div className="col" style={{ gap: 0 }}>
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
                    <span className="lbl">Total</span>
                    <b>{formatMoney(total)}</b>
                  </div>
                </div>
                <span className="help">The price the Coordinator confirmed: repeated-course hours EGP 1,000 each, new-course hours EGP 800 each.</span>
              </div>
            </Window>
            <Window title="APPROVAL" icon="file">
              <dl className="dl">
                <dt>Approved by</dt>
                <dd>
                  {request.respondedBy?.fullName || 'The Coordinator'}
                  {request.respondedAt ? ` · ${formatDate(request.respondedAt)}` : ''}
                </dd>
                <dt>Note</dt>
                <dd className="ehp-text">{request.note || '—'}</dd>
                <dt>Asked for by</dt>
                <dd>{request.advisor?.fullName ? `${request.advisor.fullName} (your advisor)` : 'Your advisor'}</dd>
                <dt>Wallet balance</dt>
                <dd>{wallet.status === 'ready' ? formatMoney(balance) : wallet.status === 'loading' ? 'Loading…' : "Couldn't load it"}</dd>
              </dl>
            </Window>
          </div>

          {stage === 'choose' && (
            <Window
              title="HOW_TO_SETTLE"
              icon="check"
              footer={
                <>
                  <span className="mut">{goHint}</span>
                  <span className="sp" />
                  {chooseAgain && (
                    <button type="button" className="btn" onClick={() => setChooseAgain(false)}>
                      <i className="ic ic-left" aria-hidden="true" />
                      Back to my attempts
                    </button>
                  )}
                  <button type="button" className="btn pri" disabled={!canGo} onClick={openConfirm}>
                    <i className="ic ic-check" aria-hidden="true" />
                    {goLabel}
                  </button>
                </>
              }
            >
              <div className="col" style={{ gap: 18 }}>
                <fieldset className="ehp-set">
                  <legend>1 · How do you want to settle {formatMoney(total)}?</legend>
                  <div className="ehp-opts">
                    <Option
                      name="ehp-option"
                      value="Pay Now"
                      checked={option === 'Pay Now'}
                      onChange={pickOption}
                      title="Pay now"
                      amount={`${formatMoney(total)} today`}
                      describedBy="ehp-pay-now"
                      points={['From your wallet or by card on the payment gateway.', `${hoursText} are added to your schedule right after the payment goes through.`]}
                    />
                    <Option
                      name="ehp-option"
                      value="Next Installment"
                      checked={option === 'Next Installment'}
                      onChange={pickOption}
                      title="Add to my next installment"
                      amount={`${formatMoney(total)} with your next installment`}
                      describedBy="ehp-defer"
                      points={['Nothing is charged now, not from your wallet or a card.', `${hoursText} are added to your schedule straight away.`]}
                    />
                  </div>
                </fieldset>

                {option === 'Pay Now' && (
                  <fieldset className="ehp-set">
                    <legend>2 · Pay with</legend>
                    <div className="ehp-opts">
                      <Option
                        name="ehp-method"
                        value="Wallet"
                        checked={chosenMethod === 'Wallet'}
                        disabled={!walletUsable}
                        onChange={setMethod}
                        title="My wallet"
                        amount={
                          wallet.status === 'ready'
                            ? short
                              ? `Balance ${formatMoney(balance)} · short by ${formatMoney(total - balance)}`
                              : `Balance ${formatMoney(balance)} → ${formatMoney(balance - total)} after`
                            : wallet.status === 'loading'
                              ? 'Loading your balance…'
                              : "Couldn't load your balance"
                        }
                        describedBy="ehp-wallet"
                        points={[
                          short
                            ? `Not enough for ${formatMoney(total)}, and part-wallet, part-card payments aren't possible. Use a card or add it to your installment.`
                            : wallet.status === 'error'
                              ? 'Your wallet balance could not be loaded, so you cannot pay from it right now.'
                              : 'Taken from your wallet balance at once. Your wallet is topped up only by refunds.'
                        ]}
                      />
                      <Option
                        name="ehp-method"
                        value="Gateway"
                        checked={chosenMethod === 'Gateway'}
                        onChange={setMethod}
                        title="Card · payment gateway"
                        amount="Sandbox gateway"
                        describedBy="ehp-card"
                        points={[
                          "You enter your card on the gateway's own page, not here. CAMPUS/OS never sees or keeps your card number, CVV or password.",
                          "You come back here when it's done."
                        ]}
                      />
                    </div>
                    {wallet.status === 'error' && (
                      <div>
                        <button type="button" className="btn sm" onClick={() => setWalletKey((key) => key + 1)}>
                          <i className="ic ic-clock" aria-hidden="true" />
                          Load my balance again
                        </button>
                      </div>
                    )}
                  </fieldset>
                )}
              </div>
            </Window>
          )}

          {stage === 'waiting' && (
            <Window
              title="PAYMENT_GATEWAY"
              icon="clock"
              footer={
                <>
                  <span className="mut">{checkedAt ? `Last checked ${formatTime(checkedAt)}` : ''}</span>
                  <span className="sp" />
                  <button type="button" className="btn" onClick={refresh}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    Check now
                  </button>
                </>
              }
            >
              <div className="alert info" role="status">
                <i className="ic ic-clock lg" aria-hidden="true" />
                <div className="col" style={{ gap: 6 }}>
                  <b className="px">
                    Waiting for the payment gateway
                    <span className="cur" style={{ marginLeft: 8 }} />
                  </b>
                  <span>
                    The gateway hasn't told us the result yet. Don't pay again: a second payment would charge you twice. This page checks every few seconds.
                  </span>
                  {latest?.createdAt && <span className="mut">Attempt started {formatDateTime(latest.createdAt)} · card</span>}
                </div>
              </div>
            </Window>
          )}

          {stage === 'retry' && (
            <Window
              title="PAYMENT_NOT_DONE"
              icon="warn"
              footer={
                <>
                  <span className="mut">Try the card again, or choose another way. Each try is kept in the attempts list.</span>
                  <span className="sp" />
                  <button type="button" className="btn" onClick={() => setChooseAgain(true)} disabled={busy}>
                    <i className="ic ic-left" aria-hidden="true" />
                    Choose another way
                  </button>
                  <button type="button" className="btn pri" onClick={retryCard} disabled={busy}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    {busy ? 'Opening the gateway…' : 'Retry card payment'}
                  </button>
                </>
              }
            >
              <div className="col" style={{ gap: 16 }}>
                <div className="alert" role="alert">
                  <i className="ic ic-warn lg" aria-hidden="true" />
                  <div className="col" style={{ gap: 6 }}>
                    <b className="px">{latest?.status === 'Cancelled' ? 'Your card payment was cancelled' : "Your card payment didn't go through"}</b>
                    <span>Nothing was charged and {courses} isn't on your schedule yet.</span>
                  </div>
                </div>
                {pageError && <ServerAlert error={pageError} title="Could not open the gateway" />}
                {attempts.length > 0 && (
                  <div className="col" style={{ gap: 8 }}>
                    <span className="lbl">Attempts</span>
                    <DataTable label="Payment attempts" className="ehp-attempts" columns={ATTEMPT_COLUMNS} rows={attempts} getRowKey={(a) => a.id} />
                  </div>
                )}
              </div>
            </Window>
          )}

          {(stage === 'paid' || stage === 'deferred') && (
            <Window
              title={stage === 'paid' ? 'RECEIPT' : 'DEFERRED_PAYMENT_CONFIRMATION'}
              icon="file"
              className="ehp-slip-win"
              footer={
                <>
                  <span className="mut">
                    {stage === 'paid'
                      ? 'A paid receipt: payment method and transaction reference included.'
                      : 'A confirmation, not a receipt: nothing has been paid yet.'}
                  </span>
                  <span className="sp" />
                  <button type="button" className="btn" onClick={() => window.print()}>
                    <i className="ic ic-print" aria-hidden="true" />
                    Print
                  </button>
                  <button type="button" className="btn pri" onClick={() => download(stage)} disabled={downloading}>
                    <i className="ic ic-down" aria-hidden="true" />
                    {downloading ? 'Downloading…' : stage === 'paid' ? 'Download receipt (PDF)' : 'Download confirmation (PDF)'}
                  </button>
                </>
              }
            >
              <div className="col" style={{ gap: 6 }}>
                <div className="alert ok" role="status">
                  <i className="ic ic-check lg" aria-hidden="true" />
                  <div className="col" style={{ gap: 6 }}>
                    <b className="px">{stage === 'paid' ? `Paid · ${courses} is on your schedule` : `Added to your next installment · ${courses} is on your schedule`}</b>
                    <span>
                      {stage === 'paid'
                        ? 'Your advisor can now finish your schedule.'
                        : `Nothing was charged. ${formatMoney(total)} is due with ${settlementOf(settlements, 'Deferred')?.installmentLabel || 'your next installment'}.`}
                    </span>
                  </div>
                </div>
                {downloadError && (
                  <div className="alert" role="alert">
                    <i className="ic ic-warn lg" aria-hidden="true" />
                    <div className="col" style={{ gap: 6 }}>
                      <b className="px">Could not download it</b>
                      <span>{notBuiltYet(downloadError) ? "The server can't make the PDF yet. Use Print for now." : downloadError.message}</span>
                    </div>
                  </div>
                )}
                <SettlementSlip kind={stage} request={request} student={student} attempt={settlementOf(settlements, stage === 'paid' ? 'Paid' : 'Deferred')} />
              </div>
            </Window>
          )}

          {(stage === 'refunded' || stage === 'cancelled') && (
            <div className="alert info" role="status">
              <i className={`ic ic-${stage === 'refunded' ? 'coin' : 'check'} lg`} aria-hidden="true" />
              <div className="col" style={{ gap: 8 }}>
                <b className="px">{stage === 'refunded' ? 'Refunded to your wallet' : 'Taken off your installment'}</b>
                <span>
                  {stage === 'refunded'
                    ? `The Coordinator cancelled this request. ${formatMoney(total)} went back to your wallet and ${courses} was taken off your schedule. Nothing to pay.`
                    : `The Coordinator cancelled this request. ${formatMoney(total)} was removed from your next installment and ${courses} was taken off your schedule. Your wallet wasn't touched.`}
                </span>
                {stage === 'refunded' && (
                  <span>
                    <Link className="btn sm" to="/advising/wallet">
                      <i className="ic ic-coin" aria-hidden="true" />
                      Open wallet
                    </Link>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* req 95: every step so far, reloaded with the page after a payment or a deferral. */}
          <ExtraHoursStatusHistory requestId={requestId} refreshKey={reloadKey} />
        </>
      )}

      {confirming && request && (
        <Modal
          title={confirming === 'defer' ? 'Confirm: add to my next installment' : confirming === 'wallet' ? 'Confirm: pay from my wallet' : 'Confirm: pay by card'}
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
          <div className="row" style={{ gap: 12 }}>
            <button type="button" className="btn" onClick={closeConfirm} disabled={busy} data-autofocus>
              {modalError ? 'Close' : 'Cancel'}
            </button>
            <span className="sp" />
            {!modalError && (
              <button type="button" className="btn ok" onClick={settle} disabled={busy}>
                <i className="ic ic-check" aria-hidden="true" />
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
