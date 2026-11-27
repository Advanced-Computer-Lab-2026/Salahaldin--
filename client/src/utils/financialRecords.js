export const shortId = (id) => (id ? `#${String(id).slice(-6).toUpperCase()}` : '—');

export const METHOD_LABELS = { Wallet: 'Wallet', Gateway: 'Card (payment gateway)', Deferred: 'Added to an installment' };

export const STATUS_TEXT = {
  Pending: 'Pending',
  Paid: 'Paid',
  Deferred: 'Deferred to next installment',
  Failed: 'Failed',
  Cancelled: 'Cancelled',
  Refunded: 'Refunded'
};

export const STATUS_CHIP = { Pending: 'amber', Paid: 'green', Deferred: 'blue', Failed: 'red', Cancelled: 'plain', Refunded: 'plain' };

const OPTION = { 'Pay Now': 'Pay now', 'Next Installment': 'Next installment' };
const METHOD = { Wallet: 'wallet', Gateway: 'gateway' };

export function settlementText(record) {
  const option = OPTION[record.settlementOption] || record.settlementOption || 'Not chosen yet';
  const how = METHOD[record.method] || record.installmentLabel;
  return how ? `${option} · ${how}` : option;
}

export const FINANCE_VIEWERS = {
  coordinator: {
    segment: 'COORDINATOR',
    base: '/coordinator/history',
    requestTo: (id) => `/coordinator/inbox/extra-hours/${id}`
  },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/history', requestTo: null }
};

export const recordTo = (base, id) => `${base}/finance/${id}`;
