import { api } from './api.js';

/*
 * Extra-hours financial records (req 98-101, export req 127), for Coordinators and Administrators.
 * Routes are in server/routes/ExtraHoursRequestsRoutes.js; the records are built by server/services/FinancialRecordService.js.
 *
 * GET /api/extraHoursRequests/financial-records           (req 98: the list)
 *   data: { records: [Record] }, newest first. One record per payment attempt or deferred charge, so a retried
 *   payment shows both attempts.
 *   Record: { id, student: { id, studentId, fullName, gucEmail } | null, requestId, amount, settlementOption
 *     ("Pay Now" | "Next Installment"), method ("Wallet" | "Gateway" | "Deferred"), status ("Pending" | "Paid" |
 *     "Deferred" | "Failed" | "Cancelled" | "Refunded"), transactionReference, deferredChargeReference,
 *     installmentLabel, createdAt, updatedAt, reversedAt }
 *   req 99, search (whole values only, not part of one):
 *     studentId=52-10101          the exact university student ID
 *     requestId=<24-character id> every payment attempt and deferred charge of that extra-hours request (400 if malformed)
 *     reference=TXN-2026-000731   a whole transaction or deferred-charge reference, ignoring case
 *   req 100, filters (combined with each other and with the search; 400 for a value not listed here):
 *     dateFrom=2026-09-01, dateTo=2026-09-30   inclusive Cairo days, on the record's date (createdAt)
 *     settlementOption=Pay Now | Next Installment
 *     status=Pending | Paid | Deferred | Failed | Cancelled | Refunded
 *
 * GET /api/extraHoursRequests/financial-records/export   (req 127)
 *   The same search and filters as the list -> a PDF of exactly those records (with per-status totals, times in Cairo),
 *   sent as a download.
 */

// The search keys (req 99) and the filter keys (req 100) the list understands. Empty values are left out, so "no
// search or filter" sends nothing.
export const SEARCH_KEYS = ['studentId', 'requestId', 'reference'];
export const FILTER_KEYS = ['dateFrom', 'dateTo', 'settlementOption', 'status'];
export const SETTLEMENT_OPTIONS = ['Pay Now', 'Next Installment'];
export const RECORD_STATUSES = ['Pending', 'Paid', 'Deferred', 'Failed', 'Cancelled', 'Refunded'];
function withSearch(path, search = {}) {
  const query = new URLSearchParams();
  [...SEARCH_KEYS, ...FILTER_KEYS].forEach((key) => {
    if (search[key]) query.set(key, search[key]);
  });
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

// Reads the records out of the agreed shape. Anything else is an error the page shows, never a silent empty list.
function readRecords(data) {
  if (data && Array.isArray(data.records)) return data.records;
  throw new Error('The server sent the financial records in an unexpected format, so they cannot be shown. Tell the team.');
}

export const financialRecordsApi = {
  list: (search, options) => api.get(withSearch('/extraHoursRequests/financial-records', search), options).then(readRecords),
  // req 127: the PDF of what the list shows (same search and filters).
  exportPdf: (search, options) => api.download(withSearch('/extraHoursRequests/financial-records/export', search), options),
  // req 101: GET /api/extraHoursRequests/financial-records/:id -> { record, request, walletTransactions }
  //   record: as in the list, plus reversedBy: { id, fullName, gucEmail } | null
  //   request: the extra-hours request (student, requestedBy, courses [{ course: { courseCode, courseName }, hours,
  //     costType }], itemizedCost, totalCost, coordinatorDecision, settlementOption, settlementStatus, responseNote,
  //     respondedBy, respondedAt, createdAt) or null
  //   walletTransactions: [{ id, type ("Credit" | "Debit"), amount, balanceAfter, date }] that this record moved
  //   400 for a malformed id, 404 for an unknown one.
  detail: (id, options) => api.get(`/extraHoursRequests/financial-records/${id}`, options),
  // req 102: POST /api/extraHoursRequests/financial-records/:id/reverse (Coordinator, Administrator)
  //   A Paid record is refunded to the student's wallet; a Deferred record (unpaid deferred charge) is cancelled and
  //   taken off the next installment with no wallet credit. Only for an approved request, and only once. The request's
  //   extra hours are revoked and its courses are taken off a draft (not Processed) schedule.
  //   -> the record's details again (as detail above) plus removedFromSchedule: [courseId]
  //   409 when it was already refunded or cancelled, has no charge (Pending, Failed), or its request is not approved.
  reverse: (id, options) => api.post(`/extraHoursRequests/financial-records/${id}/reverse`, {}, options)
};
