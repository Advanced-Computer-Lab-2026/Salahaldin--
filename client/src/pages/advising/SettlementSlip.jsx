import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import { requestNumber } from '../../utils/wallet.js';

const money = (amount) => (Number.isFinite(amount) ? amount.toLocaleString('en-US') : '—');
const upper = (text) => String(text || '—').toUpperCase();

export default function SettlementSlip({ kind, request, student, attempt }) {
  const paid = kind === 'paid';
  const title = paid ? 'PAID RECEIPT' : 'DEFERRED-PAYMENT CONFIRMATION';
  const amount = attempt?.amount ?? request.total;
  const lines = paid
    ? [
        ['PAID BY', attempt?.method === 'Wallet' ? 'WALLET' : 'CARD (GATEWAY)'],
        ['TRANSACTION', upper(attempt?.transactionReference)],
        ['PAID ON', attempt?.createdAt ? upper(formatDateTime(attempt.createdAt)) : '—'],
        ...(Number.isFinite(attempt?.balanceAfter) ? [['WALLET AFTER', `EGP ${money(attempt.balanceAfter)}`]] : [])
      ]
    : [
        ['INSTALLMENT', upper(attempt?.installmentLabel || 'Next installment')],
        ...(attempt?.dueDate ? [['DUE BY', upper(formatDate(attempt.dueDate))]] : []),
        ['AMOUNT DUE', `EGP ${money(amount)}`],
        ['CHARGE REF', upper(attempt?.deferredChargeReference)],
        ['CONFIRMED', attempt?.createdAt ? upper(formatDateTime(attempt.createdAt)) : '—']
      ];

  return (
    <div className="ehp-slip-wrap">
      <article className="ehp-slip" aria-label={paid ? 'Paid receipt' : 'Deferred-payment confirmation, not a paid receipt'}>
        <div className="ehp-slip-c ehp-slip-b">CAMPUS/OS BURSAR</div>
        <div className="ehp-slip-c">{title}</div>
        <div className="ehp-slip-rule" aria-hidden="true" />
        <div className="ehp-slip-line">
          <span>{upper(student?.fullName)}</span>
          <span>{student?.studentId || ''}</span>
        </div>
        <div className="ehp-slip-line">
          <span>REQUEST</span>
          <span>#{requestNumber(request.id)}</span>
        </div>
        <div className="ehp-slip-line">
          <span>APPROVED</span>
          <span>{request.respondedAt ? upper(formatDate(request.respondedAt)) : '—'}</span>
        </div>
        <div className="ehp-slip-rule" aria-hidden="true" />
        {request.courses.map((course) => (
          <div key={course.key}>
            <div className="ehp-slip-line ehp-slip-item">
              <span>{upper(`${course.code} ${course.name}`)}</span>
              <span>{money(course.subtotal)}</span>
            </div>
            <div className="ehp-slip-line ehp-slip-sub">
              <span>
                {course.hours ?? '—'} HRS × {money(course.rate)} · {upper(course.costType)}
              </span>
            </div>
          </div>
        ))}
        <div className="ehp-slip-rule" aria-hidden="true" />
        <div className="ehp-slip-total">
          <span>{paid ? 'PAID' : 'DUE LATER'}</span>
          <span>EGP {money(amount)}</span>
        </div>
        <div className="ehp-slip-rule" aria-hidden="true" />
        {lines.map(([k, v]) => (
          <div key={k} className="ehp-slip-line">
            <span>{k}</span>
            <span>{v}</span>
          </div>
        ))}
        {!paid && <div className="ehp-slip-note">NOT A PAID RECEIPT. THIS AMOUNT IS ADDED TO YOUR NEXT INSTALLMENT.</div>}
        <div className="ehp-slip-c ehp-slip-keep">KEEP THIS SLIP</div>
        <span className={`stamp ${paid ? 'green' : 'blue'} ehp-slip-stamp`} aria-hidden="true">
          {paid ? 'PAID' : 'DEFERRED'}
        </span>
      </article>
    </div>
  );
}
