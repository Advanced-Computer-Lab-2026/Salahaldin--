// Shared by the extra-hours financial records list (req 98-100) and one record's details page (req 101).

// A request has no number of its own: the end of its id is enough to tell two apart.
export const shortId = (id) => (id ? `#${String(id).slice(-6).toUpperCase()}` : '—');

// How the money moved, from the record's method.
export const METHOD_LABELS = { Wallet: 'Wallet', Gateway: 'Card (payment gateway)', Deferred: 'Added to an installment' };

// The list page and the details page for each role. Only the Coordinator has a page for one extra-hours request.
export const FINANCE_VIEWERS = {
  coordinator: {
    segment: 'COORDINATOR',
    base: '/coordinator/history',
    requestTo: (id) => `/coordinator/inbox/extra-hours/${id}`
  },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/history', requestTo: null }
};

export const recordTo = (base, id) => `${base}/finance/${id}`;
