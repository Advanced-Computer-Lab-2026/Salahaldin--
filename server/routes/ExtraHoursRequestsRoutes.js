/**
 * routes/ExtraHoursRequestsRoutes.js
 *
 * Express router for the `extraHoursRequests` resource: Extra-hours request,
 * Coordinator decision, and the whole payment/settlement flow (req 83-102).
 * Mounted at /api/extraHoursRequests by index.js.
 *
 * router.use(authenticate) makes every route below require a logged-in
 * session. authorize(...) adds a role guard with the roles the Requirements
 * sheet lists for that endpoint's req # (its "As a" column).
 *
 * Deliverable: keep this file as the one list of the resource's endpoints.
 * When an endpoint is added or changed, update its line here, the matching
 * stub comment in the controller and the Postman collection together. Keep
 * literal paths (e.g. /mine) above parameterised ones (/:id), because
 * Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/ExtraHoursRequestsController");

const router = express.Router();

// PUBLIC, so it stays above authenticate: the payment gateway sends the student's browser here, possibly after the
// session ran out. It trusts nothing in the address but the attempt's random token.
router.get("/gateway/return", controller.gatewayReturn); // req 91, 93 — Record what the gateway says happened, then redirect to /advising/extra-hours/:id.

router.use(authenticate);

router.post("/", authorize("Advisor"), controller.createRequest); // req 83 — Advisor requests extra hours; server enforces probation/34-hour/graduating-within-year rules.
router.get("/", authorize("Coordinator", "Advisor"), controller.listRequests); // req 84,85,86 — Coordinator list/search/filter; an Advisor sees only their own requests (needed for req 96).
router.get("/financial-records", authorize("Coordinator", "Administrator"), controller.listFinancialRecords); // req 98,99,100,101 — Coordinator/Administrator list/search/filter across ExtraHoursSettlement.
router.get("/financial-records/export", authorize("Coordinator", "Administrator"), controller.exportFinancialRecords); // req 127 — Export the filtered records as a PDF: same dateFrom/dateTo/settlementOption/status/studentId/requestId/reference as the list; times in Cairo.
router.get("/financial-records/:id", authorize("Coordinator", "Administrator"), controller.getFinancialRecord); // req 101 — Open one record from the list: the record, its request and its wallet transactions.
router.post("/financial-records/:id/reverse", authorize("Coordinator", "Administrator"), controller.reverseRecord); // req 102 — Refund a paid charge to wallet, or cancel an unpaid deferred charge; revoke the hours.
router.get("/mine", authorize("AdvisingStudent"), controller.getMyRequests); // req 88/90
router.get("/mine/history", authorize("AdvisingStudent"), controller.getMyPaymentHistory); // req 97 — Student's own payment/deferred-charge history.
router.get("/:id", authorize("AdvisingStudent", "Advisor", "Coordinator"), controller.getRequest); // req 88 — Full itemized breakdown once approved. (Advisor/Coordinator read access added for req 87, 96.)
router.post("/:id/decide", authorize("Coordinator"), controller.decideRequest); // req 87 — Approve confirms eligibility + itemized cost; does NOT activate hours yet.
router.post("/:id/withdraw", authorize("Advisor"), controller.withdrawRequest); // req 96 — Advisor withdraws before Coordinator decision.
router.post("/:id/payment-choice", authorize("AdvisingStudent"), controller.choosePaymentPath); // req 90 — Pay now vs. defer to next installment.
router.post("/:id/pay", authorize("AdvisingStudent"), controller.payNow); // req 91 — Wallet or gateway (sandbox) — activate hours only after success.
router.post("/:id/defer", authorize("AdvisingStudent"), controller.deferToInstallment); // req 92 — Create a deferred charge; activates hours immediately.
router.post("/:id/retry", authorize("AdvisingStudent"), controller.retryPayment); // req 93 — Retry a failed/cancelled gateway attempt — creates a new ExtraHoursSettlement row.
router.get("/:id/receipt", authorize("AdvisingStudent"), controller.getReceipt); // req 94 — Paid receipt or deferred-payment confirmation (never mislabel one as the other).
router.get("/:id/status", authorize("AdvisingStudent", "Advisor", "Coordinator"), controller.getStatusHistory); // req 95 — Decision + settlement status history.

module.exports = router;
