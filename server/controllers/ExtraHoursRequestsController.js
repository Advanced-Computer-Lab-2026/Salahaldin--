/**
 * controllers/ExtraHoursRequestsController.js
 *
 * Request handlers for the `extraHoursRequests` resource: Extra-hours
 * request, Coordinator decision, and the whole payment/settlement flow (req
 * 83-102). Each handler is wired to its method, path and role guard in
 * routes/ExtraHoursRequestsRoutes.js, mounted at /api/extraHoursRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const ExtraHoursSettlement = require("../models/ExtraHoursSettlement");

// POST /api/extraHoursRequests — req 83 — Advisor requests extra hours; server enforces probation/34-hour/graduating-within-year rules.
async function createRequest(req, res) {
  const request = await require("../services/ExtraHoursSubmissionService").submit(req.user, req.body);
  res.status(201).json({ success: true, data: { request }, error: null });
}

// GET /api/extraHoursRequests — req 84,85,86 — Coordinator list/search/filter.
async function listRequests(req, res) {
  const { readRequests, findStudentIds, requestFilters } = require("../services/ExtraHoursRequestListService");
  // The existing Advisor route is restricted to requests made by that Advisor.
  const filter = req.user.role === "Advisor" ? { requestedBy: req.user._id } : {};
  const { readText } = require("../services/RequestReviewService");
  const studentId = readText(req.query, "studentId");
  if (studentId) filter.student = { $in: await findStudentIds(studentId) };
  // AND the caller's scope with filters: advisorId must never override ownership.
  const requests = await readRequests({ $and: [filter, requestFilters(req.query)] });
  res.json({ success: true, data: { requests }, error: null });
}

// GET /api/extraHoursRequests/financial-records — req 98,99,100,101 — Coordinator/Administrator list/search/filter across ExtraHoursSettlement.
// req 98: every payment attempt and deferred charge, newest first, with the student, request, amount,
// settlement option, transaction or deferred-charge reference, dates and status. data: { records }.
// req 100: optional filters, see FinancialRecordService.recordFilters (dateFrom, dateTo, settlementOption, status).
// req 99: optional search, see FinancialRecordService.recordSearch (studentId, requestId, reference). Search and filters combine.
async function listFinancialRecords(req, res) {
  const { readRecords, recordFilters, recordSearch } = require("../services/FinancialRecordService");
  const records = await readRecords({ ...recordFilters(req.query), ...(await recordSearch(req.query)) });
  res.json({ success: true, data: { records }, error: null });
}

// GET /api/extraHoursRequests/financial-records/export — req 127 — Coordinator/Administrator export of the filtered records.
// The displayed records as a PDF download: the same filters and search as the list (req 98-100: dateFrom, dateTo,
// settlementOption, status, studentId, requestId, reference), run through the same FinancialRecordService functions, so the
// file holds exactly the records the screen shows, newest first. The heading says which filters were used and gives the
// count and amount per status (no single grand total). Bad parameters answer 400 as JSON. An empty result is still a PDF.
// Times are written in Cairo time.
async function exportFinancialRecords(req, res) {
  const { readRecords, recordFilters, recordSearch, statusTotals } = require("../services/FinancialRecordService");
  const { buildFinancialRecordsPdf } = require("../services/PdfService");
  const { readText } = require("../services/RequestReviewService");
  const records = await readRecords({ ...recordFilters(req.query), ...(await recordSearch(req.query)) });
  const filters = Object.fromEntries(
    ["dateFrom", "dateTo", "settlementOption", "status", "studentId", "requestId", "reference"].map((name) => [name, readText(req.query, name)])
  );
  const pdf = await buildFinancialRecordsPdf({ filters, records, totals: statusTotals(records) });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date()); // 2026-11-14
  res.type("application/pdf");
  res.attachment(`extra-hours-financial-records-${today}.pdf`);
  res.send(pdf);
}

// GET /api/extraHoursRequests/financial-records/:id — req 101 — Coordinator/Administrator opens one record from the list.
// data: { record, request, walletTransactions }, see FinancialRecordService.readRecordDetails. 400 malformed id, 404 unknown.
async function getFinancialRecord(req, res) {
  const { readRecordDetails } = require("../services/FinancialRecordService");
  const details = await readRecordDetails(req.params.id);
  res.json({ success: true, data: details, error: null });
}

// POST /api/extraHoursRequests/financial-records/:id/reverse — req 102 — Refund a paid charge to wallet, or cancel an unpaid deferred charge; revoke the hours.
// A paid charge is refunded to the student's wallet; an unpaid deferred charge is cancelled with no wallet credit.
// Each happens once, and the request's courses leave the student's unprocessed draft (see ExtraHoursReversalService).
// data: the record's details after the reversal, as GET /financial-records/:id shows them (req 101), plus
// removedFromSchedule: the ids of the courses taken out of the draft (empty when there were none to take out).
// 400 malformed id, 404 unknown record, 409 when the record has nothing to reverse (already refunded or cancelled,
// failed, or its request is not approved).
async function reverseRecord(req, res) {
  const result = await require("../services/ExtraHoursReversalService").reverse(req.user, req.params.id);
  const details = await require("../services/FinancialRecordService").readRecordDetails(req.params.id);
  res.json({ success: true, data: { ...details, removedFromSchedule: result.removedCourseIds }, error: null });
}

// GET /api/extraHoursRequests/mine/history — req 97 — Student's own payment/deferred-charge history.
async function getMyPaymentHistory(req, res) {
  // The authenticated student is the only selector; query parameters cannot select another owner.
  // Tasks 91/92 persist wallet/deferred records; gateway attempt creation remains disabled pending configuration.
  // TODO: awaiting task 102 — retain reversed settlements and their reversal timestamp.
  const settlements = await ExtraHoursSettlement.find({ student: req.user._id })
    .select("request method amount status transactionReference deferredChargeReference installmentLabel createdAt updatedAt reversedAt")
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  // Derive the option from this attempt's method, not the request's mutable current choice.
  const options = { Wallet: "Pay Now", Gateway: "Pay Now", Deferred: "Next Installment" };
  const records = settlements.map((entry) => ({
    id: entry._id,
    requestId: entry.request ?? null,
    settlementOption: options[entry.method] ?? null,
    method: entry.method,
    status: entry.status,
    amount: entry.amount ?? null,
    transactionReference: entry.transactionReference ?? null,
    deferredChargeReference: entry.deferredChargeReference ?? null,
    installmentLabel: entry.installmentLabel ?? null,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    reversedAt: entry.reversedAt ?? null,
  }));
  res.json({ success: true, data: { studentId: req.user._id, records }, error: null });
}

// GET /api/extraHoursRequests/:id — req 88 — Full itemized breakdown once approved.
async function getRequest(req, res) {
  const { readRequest } = require("../services/ExtraHoursRequestDetailsService");
  let request = await readRequest(req.params.id, req.user); // authorizes, before the gateway is asked anything
  // req 91/93: a card attempt that finished (or expired) is recorded now, so the page never waits on a closed tab.
  if (await ExtraHoursSettlement.exists({ request: request._id, method: "Gateway", status: "Pending" })) {
    await require("../services/ExtraHoursGatewayService").reconcile(String(request._id));
    request = await readRequest(req.params.id, req.user);
  }
  if (!request.student?._id) throw require("../services/RequestReviewService").httpError(409, "Request references a missing student");
  request.settlements = await ExtraHoursSettlement.find({ request: request._id, student: request.student._id })
    .select("method status amount transactionReference deferredChargeReference installmentLabel failureReason createdAt updatedAt reversedAt")
    .sort({ createdAt: -1, _id: -1 }).lean();
  res.json({ success: true, data: { request }, error: null });
}

// POST /api/extraHoursRequests/:id/decide — req 87 — Approve confirms eligibility + itemized cost; does NOT activate hours yet.
async function decideRequest(req, res) {
  const request = await require("../services/ExtraHoursDecisionService").decide(req.user, req.params.id, req.body);
  res.json({ success: true, data: { request }, error: null });
}

// The advising schedule stage that waits for the Coordinator's extra-hours decision.
const WAITING_FOR_EXTRA_HOURS = "Pending Approval";

// req 96: once the student has no live (still waiting) extra-hours request left, the schedules that were waiting for it go back
// to the status they had before the request (scheduleStatusBefore; without it Ready for Student Review if the
// schedule had been marked ready, else Draft). Returns the status the schedule now has, or null if none changed.
async function restoreScheduleStatus(request, session) {
  const ExtraHoursRequest = require("../models/ExtraHoursRequest");
  const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
  // Live = still waiting: undecided, or approved without a settlement yet (the same rule req 83 uses to refuse a
  // second request). A request already paid, deferred, cancelled or refunded no longer holds the schedule.
  const live = await ExtraHoursRequest.exists({
    student: request.student,
    _id: { $ne: request._id },
    coordinatorDecision: { $in: ["Pending", "Approved"] },
    settlementStatus: { $nin: ["Paid", "Deferred to Next Installment", "Cancelled", "Refunded"] },
  }).session(session);
  if (live) return null;
  const schedules = await AdvisingStudentSchedule.find({ student: request.student, status: WAITING_FOR_EXTRA_HOURS })
    .select("readyForReviewAt studentConfirmedAt")
    .session(session)
    .lean();
  let restored = null;
  for (const schedule of schedules) {
    restored = request.scheduleStatusBefore || (schedule.studentConfirmedAt ? "Ready to Process" : schedule.readyForReviewAt ? "Ready for Student Review" : "Draft");
    await AdvisingStudentSchedule.updateOne(
      { _id: schedule._id, status: WAITING_FOR_EXTRA_HOURS },
      { $set: { status: restored } },
      { session, runValidators: true }
    );
  }
  return restored;
}

// POST /api/extraHoursRequests/:id/withdraw — req 96 — Advisor withdraws before Coordinator decision.
// Only the Advisor who sent the request, and only while it is undecided with no settlement choice. Records who
// withdrew it and when (respondedBy, respondedAt) and puts the student's schedule back to its status from before
// the request (restoreScheduleStatus), all in one transaction.
// 200 -> { request: { id, coordinatorDecision, respondedBy, respondedAt, updatedAt }, scheduleStatus }
//   scheduleStatus: the schedule's restored status, or null when no schedule was waiting on this request.
async function withdrawRequest(req, res) {
  const mongoose = require("mongoose");
  const { requireObjectId, httpError } = require("../services/RequestReviewService");
  const ExtraHoursRequest = require("../models/ExtraHoursRequest");
  const { id } = req.params;
  requireObjectId(id, "extra-hours request ID");
  const owner = { _id: id, requestedBy: req.user._id };
  // Approval and withdrawal must share the Pending condition; competing transactions cannot both succeed.
  // One conditional write: never withdraw a decided request or one that has entered settlement.
  let request = null;
  let scheduleStatus = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      scheduleStatus = null;
      request = await ExtraHoursRequest.findOneAndUpdate(
        { ...owner, coordinatorDecision: "Pending", settlementOption: null, settlementStatus: null },
        { $set: { coordinatorDecision: "Withdrawn", respondedBy: req.user._id, respondedAt: new Date() },
          $push: { events: { action: "Withdrawn", actor: req.user._id, at: new Date(), coordinatorDecision: "Withdrawn" } } },
        { returnDocument: "after", runValidators: true, session }
      ).lean();
      if (request) scheduleStatus = await restoreScheduleStatus(request, session);
    });
  } finally {
    await session.endSession();
  }
  if (!request) {
    if (!await ExtraHoursRequest.exists(owner)) {
      throw httpError(404, "Extra-hours request not found");
    }
    throw httpError(409, "Only an undecided request without a settlement choice can be withdrawn");
  }
  res.json({ success: true, data: { request: {
    id: request._id,
    coordinatorDecision: request.coordinatorDecision,
    respondedBy: request.respondedBy,
    respondedAt: request.respondedAt,
    updatedAt: request.updatedAt,
  }, scheduleStatus }, error: null });
}

// POST /api/extraHoursRequests/:id/payment-choice — req 90 — Pay now vs. defer to next installment.
async function choosePaymentPath(req, res) {
  const request = await require("../services/ExtraHoursPaymentChoiceService").choose(req.user, req.params.id, req.body?.option);
  res.json({ success: true, data: { request }, error: null });
}

// POST /api/extraHoursRequests/:id/pay — req 91 — Wallet or gateway (sandbox) — activate hours only after success.
// GET /api/extraHoursRequests/gateway/return?attempt=&token=[&cancelled=1] — req 91, 93 — Where the sandbox gateway
// sends the student back. PUBLIC (no session needed): the attempt's random token proves the address is ours, and the
// result is read from the gateway itself, never from the address. Always redirects to the request's page.
async function gatewayReturn(req, res) {
  const Gateway = require("../services/ExtraHoursGatewayService");
  const config = require("../config");
  const attempt = await Gateway.findReturningAttempt(req.query.attempt, req.query.token);
  if (!attempt) return res.redirect(`${config.clientOrigin}/advising/extra-hours`);
  // The one place a handler catches: this is the student's BROWSER coming back, so it must land on the page even when
  // the gateway can't be reached just now. The page keeps checking, and GET /:id records the result later.
  try {
    if (req.query.cancelled === "1") await Gateway.cancel(attempt);
    else await Gateway.sync(attempt);
  } catch (error) {
    console.error(`Could not record a gateway return for attempt ${attempt._id}: ${error.message}`);
  }
  // The address comes from our own record and the configured client, never from the request: no open redirect.
  return res.redirect(`${config.clientOrigin}/advising/extra-hours/${attempt.request}`);
}
async function payNow(req, res) {
  if (!["Wallet", "Gateway"].includes(req.body?.method)) throw require("../services/RequestReviewService").httpError(400, "method must be Wallet or Gateway");
  const data = await require("../services/ExtraHoursSettlementService").settle(req.user, req.params.id, req.body.method);
  res.json({ success: true, data, error: null });
}

// POST /api/extraHoursRequests/:id/defer — req 92 — Create a deferred charge; activates hours immediately.
async function deferToInstallment(req, res) {
  const data = await require("../services/ExtraHoursSettlementService").settle(req.user, req.params.id, "Deferred");
  res.json({ success: true, data, error: null });
}

// POST /api/extraHoursRequests/:id/retry — req 93 — Retry a failed/cancelled gateway attempt — creates a new ExtraHoursSettlement row.
async function retryPayment(req, res) {
  const data = await require("../services/ExtraHoursRetryService").retry(req.user, req.params.id);
  res.json({ success: true, data, error: null });
}

// GET /api/extraHoursRequests/:id/receipt — req 94 — Paid receipt or deferred-payment confirmation (never mislabel one as the other).
async function getReceipt(req, res) {
  const data = await require("../services/ExtraHoursReceiptService").receipt(req.user, req.params.id);
  const pdf = await require("../services/PdfService").buildExtraHoursReceiptPdf(data);
  res.type("application/pdf");
  res.attachment("extra-hours-" + (data.settlement.method === "Deferred" ? "confirmation" : "receipt") + "-" + data.requestId + ".pdf");
  res.send(pdf);
}

// GET /api/extraHoursRequests/:id/status — req 95 — Decision + settlement status history.
async function getStatusHistory(req, res) {
  const data = await require("../services/ExtraHoursStatusHistoryService").history(req.user, req.params.id);
  res.json({ success: true, data, error: null });
}

async function getMyRequests(req, res) {
  const requests = await require("../services/ExtraHoursRequestListService").readRequests({ student: req.user._id, coordinatorDecision: "Approved" });
  res.json({ success: true, data: { requests }, error: null });
}

module.exports = {
  getMyRequests,
  createRequest,
  listRequests,
  listFinancialRecords,
  exportFinancialRecords,
  getFinancialRecord,
  reverseRecord,
  getMyPaymentHistory,
  getRequest,
  decideRequest,
  withdrawRequest,
  choosePaymentPath,
  gatewayReturn,
  payNow,
  deferToInstallment,
  retryPayment,
  getReceipt,
  getStatusHistory,
};
