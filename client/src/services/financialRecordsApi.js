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
 *   Search (req 99), filters (req 100) and export (req 127) are separate requirements.
 */

// Reads the records out of the agreed shape. Anything else is an error the page shows, never a silent empty list.
function readRecords(data) {
  if (data && Array.isArray(data.records)) return data.records;
  throw new Error('The server sent the financial records in an unexpected format, so they cannot be shown. Tell the team.');
}

export const financialRecordsApi = {
  list: (options) => api.get('/extraHoursRequests/financial-records', options).then(readRecords)
};
