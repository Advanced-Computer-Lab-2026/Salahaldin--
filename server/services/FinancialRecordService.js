/**
 * services/FinancialRecordService.js
 *
 * Read-only extra-hours financial records for Coordinators and Administrators
 * (req 98-101). One record per ExtraHoursSettlement row: each payment attempt
 * or deferred charge, so a retried payment shows both attempts.
 *
 * Settlement rows are written by req 91-93 and reversed by req 102. Until those
 * are built, the records come from the seed.
 */

const ExtraHoursSettlement = require("../models/ExtraHoursSettlement");
const User = require("../models/User");
const { submittedRange, readChoice, readText, readObjectId, escapeRegex } = require("./RequestReviewService");
const { findStudentIds } = require("./ExtraHoursRequestListService");

// The settlement option comes from this row's method, not the request's current choice (as in req 97).
const SETTLEMENT_OPTIONS = { Wallet: "Pay Now", Gateway: "Pay Now", Deferred: "Next Installment" };

function toRecord(settlement) {
  const { student } = settlement;
  return {
    id: settlement._id,
    student: student
      ? { id: student._id, studentId: student.studentId ?? null, fullName: student.fullName, gucEmail: student.gucEmail }
      : null,
    requestId: settlement.request ?? null,
    amount: settlement.amount ?? null,
    settlementOption: SETTLEMENT_OPTIONS[settlement.method] ?? null,
    method: settlement.method,
    status: settlement.status,
    transactionReference: settlement.transactionReference ?? null,
    deferredChargeReference: settlement.deferredChargeReference ?? null,
    installmentLabel: settlement.installmentLabel ?? null,
    createdAt: settlement.createdAt,
    updatedAt: settlement.updatedAt,
    reversedAt: settlement.reversedAt ?? null,
  };
}

// Newest first, then by descending id so records created at the same moment keep a stable order.
async function readRecords(filter = {}) {
  const settlements = await ExtraHoursSettlement.find(filter)
    .populate({ path: "student", model: User, select: "fullName gucEmail studentId" })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  return settlements.map(toRecord);
}

// Req 100: the optional filters, combined with AND. 400 for an invalid value.
//   dateFrom, dateTo   YYYY-MM-DD, inclusive Cairo calendar days, on the record's date (createdAt)
//   settlementOption   "Pay Now" (Wallet or Gateway) or "Next Installment" (Deferred)
//   status             one of the settlement statuses (Pending, Paid, Deferred, Failed, Cancelled, Refunded)
function recordFilters(query) {
  const filter = {};
  const dates = submittedRange(query, "dateFrom", "dateTo");
  if (dates) filter.createdAt = dates;

  const option = readChoice(query, "settlementOption", [...new Set(Object.values(SETTLEMENT_OPTIONS))]);
  if (option) {
    const methods = Object.keys(SETTLEMENT_OPTIONS).filter((method) => SETTLEMENT_OPTIONS[method] === option);
    filter.method = { $in: methods };
  }

  const status = readChoice(query, "status", ExtraHoursSettlement.schema.path("status").enumValues);
  if (status) filter.status = status;
  return filter;
}

// Req 99: optional search, combined with the filters above.
//   studentId   the exact university student ID (e.g. 52-10101), as in the request list's search (req 85)
//   requestId   the extra-hours request's id: every payment attempt and deferred charge of that request
//   reference   a whole transaction or deferred-charge reference (e.g. TXN-2026-000731 or DEF-2026-0042),
//               ignoring case, so the Coordinator need not know which kind it is
async function recordSearch(query) {
  const search = {};
  const studentId = readText(query, "studentId");
  if (studentId) search.student = { $in: await findStudentIds(studentId) };
  const requestId = readObjectId(query, "requestId");
  if (requestId) search.request = requestId;
  const reference = readText(query, "reference");
  if (reference) {
    const exact = new RegExp(`^${escapeRegex(reference)}$`, "i");
    search.$or = [{ transactionReference: exact }, { deferredChargeReference: exact }];
  }
  return search;
}

module.exports = { readRecords, recordFilters, recordSearch };
