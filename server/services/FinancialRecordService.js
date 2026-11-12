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
const { submittedRange } = require("./RequestReviewService");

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
function recordFilters(query) {
  const filter = {};
  const dates = submittedRange(query, "dateFrom", "dateTo");
  if (dates) filter.createdAt = dates;
  return filter;
}

module.exports = { readRecords, recordFilters };
