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
 *   Filters (req 100) and export (req 127) are separate requirements.
 */

// The search keys the list understands (req 99). Empty values are left out, so "no search" sends nothing.
export const SEARCH_KEYS = ['studentId', 'requestId', 'reference'];
function withSearch(path, search = {}) {
  const query = new URLSearchParams();
  SEARCH_KEYS.forEach((key) => {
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
  list: (search, options) => api.get(withSearch('/extraHoursRequests/financial-records', search), options).then(readRecords)
};
