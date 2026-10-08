const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function egp(amount) {
  const value = Math.abs(Number(amount) || 0);
  return `EGP ${(Number.isInteger(value) ? whole : cents).format(value)}`;
}

export const isCredit = (entry) => entry.type === 'Credit';

export const signedAmount = (entry) => `${isCredit(entry) ? '+' : '−'} ${egp(entry.amount)}`;

export const requestNumber = (id) => (id ? String(id).slice(-6).toUpperCase() : '');

export const TABS = [
  { key: 'all', label: 'All', icon: 'list', noun: 'transactions' },
  { key: 'credits', label: 'Refund credits', icon: 'plus', noun: 'refund credits' },
  { key: 'debits', label: 'Payment debits', icon: 'coin', noun: 'payment debits' }
];

export const EMPTY = {
  all: ['No wallet activity yet', 'Refunds and wallet payments will appear here.'],
  credits: ['No refund credits', 'A refund appears here when a paid extra-hours charge is refunded to your wallet.'],
  debits: ['No payment debits', 'A payment appears here when you pay for extra hours from your wallet.']
};

const time = (value) => {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

export function normalizeWallet(data) {
  const list = Array.isArray(data?.transactions) ? data.transactions : [];
  return {
    balance: Number(data?.balance) || 0,
    transactions: list
      .filter((entry) => entry && (entry.type === 'Credit' || entry.type === 'Debit'))
      .map((entry, index) => ({
        key: String(entry.id ?? entry._id ?? index),
        order: index,
        type: entry.type,
        amount: Number(entry.amount) || 0,
        date: entry.date,
        balanceAfter: entry.balanceAfter == null ? null : Number(entry.balanceAfter),
        reference: entry.transactionReference || '',
        request: requestNumber(entry.requestId)
      }))
  };
}

export const inTab = (entry, tab) => tab === 'all' || (tab === 'credits' ? isCredit(entry) : !isCredit(entry));

export const total = (list, type) => list.filter((entry) => entry.type === type).reduce((sum, entry) => sum + entry.amount, 0);

export function matches(entry, query) {
  const text = query.trim().toLowerCase().replace(/^#/, '');
  if (!text) return true;
  return `${entry.reference} ${entry.request}`.toLowerCase().includes(text);
}

export function sortEntries(list, sortBy, sortDir) {
  const dir = sortDir === 'asc' ? 1 : -1;
  const value = (entry) => (sortBy === 'amount' ? (isCredit(entry) ? entry.amount : -entry.amount) : time(entry.date));
  return [...list].sort((a, b) => (value(a) - value(b)) * dir || (a.order - b.order) * -dir);
}

export function relatedText(entry) {
  if (isCredit(entry)) return entry.reference ? `Refund of payment ${entry.reference}` : 'Refund to your wallet';
  return entry.reference ? `Payment ${entry.reference}` : 'Payment from your wallet';
}

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;