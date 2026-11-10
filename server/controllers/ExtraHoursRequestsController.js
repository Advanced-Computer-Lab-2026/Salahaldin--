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
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/extraHoursRequests — req 84,85,86 — Coordinator list/search/filter.
async function listRequests(req, res) {
  const { readRequests } = require("../services/ExtraHoursRequestListService");
  // The existing Advisor route is restricted to requests made by that Advisor.
  const filter = req.user.role === "Advisor" ? { requestedBy: req.user._id } : {};
  const requests = await readRequests(filter);
  res.json({ success: true, data: { requests }, error: null });
}

// GET /api/extraHoursRequests/financial-records — req 98,99,100,101 — Coordinator/Administrator list/search/filter across ExtraHoursSettlement.
async function listFinancialRecords(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/financial-records/:id/reverse — req 102 — Refund a paid charge to wallet, or cancel an unpaid deferred charge; revoke the hours.
async function reverseRecord(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/extraHoursRequests/mine/history — req 97 — Student's own payment/deferred-charge history.
async function getMyPaymentHistory(req, res) {
  // The authenticated student is the only selector; query parameters cannot select another owner.
  // TODO: awaiting tasks 91/92/93 — persist each payment attempt or deferred charge separately.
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
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/:id/decide — req 87 — Approve confirms eligibility + itemized cost; does NOT activate hours yet.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/:id/withdraw — req 96 — Advisor withdraws before Coordinator decision.
async function withdrawRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/:id/payment-choice — req 90 — Pay now vs. defer to next installment.
async function choosePaymentPath(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/:id/pay — req 91 — Wallet or gateway (sandbox) — activate hours only after success.
async function payNow(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/:id/defer — req 92 — Create a deferred charge; activates hours immediately.
async function deferToInstallment(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/extraHoursRequests/:id/retry — req 93 — Retry a failed/cancelled gateway attempt — creates a new ExtraHoursSettlement row.
async function retryPayment(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/extraHoursRequests/:id/receipt — req 94 — Paid receipt or deferred-payment confirmation (never mislabel one as the other).
async function getReceipt(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/extraHoursRequests/:id/status — req 95 — Decision + settlement status history.
async function getStatusHistory(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createRequest,
  listRequests,
  listFinancialRecords,
  reverseRecord,
  getMyPaymentHistory,
  getRequest,
  decideRequest,
  withdrawRequest,
  choosePaymentPath,
  payNow,
  deferToInstallment,
  retryPayment,
  getReceipt,
  getStatusHistory,
};
