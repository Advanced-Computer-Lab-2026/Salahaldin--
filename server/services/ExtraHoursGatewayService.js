/**
 * services/ExtraHoursGatewayService.js
 *
 * Card payments for approved extra hours through the sandbox gateway (req 91 and 93).
 *
 *   start    (pay with "Gateway", or retry): checks the request can still get its hours, opens a Stripe Checkout page,
 *            saves a Pending attempt and answers { redirectUrl }. While that page is still open, asking again answers
 *            the same page; there is never a second open attempt.
 *   sync     asks Stripe what happened to a Pending attempt and records it. It is the only place an attempt leaves
 *            Pending, and it never believes anything but Stripe:
 *              paid     -> the attempt is Paid and the hours and courses are applied, in one transaction, once;
 *              expired  -> Failed when a card was refused on the page (the student is told, req 117), else Cancelled;
 *              open     -> still waiting.
 *            If the money was taken but the hours can no longer be applied (the schedule was processed meanwhile, say),
 *            the payment is refunded through the gateway, the attempt is Failed with the reason and the student is told.
 *   cancel   the student came back with "cancel": the page is closed first, so it can't be paid later, then synced.
 *   reconcile(requestId) syncs the request's Pending attempt. The reads of a request call it, so an attempt whose
 *            student closed the tab never stays Pending.
 *
 * Statuses and history are written together with each change (events, req 95). No card data ever reaches the platform.
 */

const crypto = require("node:crypto");
const config = require("../config");
const { Request, Settlement, Notifications, httpError, transaction, event, owned, price, unsettled } = require("./ExtraHoursWorkflowCommonService");
const { activate } = require("./ExtraHoursActivationService");
const Gateway = require("./PaymentGatewayService");

const SECRET_FIELDS = "+gatewaySessionId +gatewayReturnToken +gatewayCheckoutUrl";
const RETURN_PATH = "/api/extraHoursRequests/gateway/return";

const pendingAttempt = (requestId) => Settlement.findOne({ request: requestId, method: "Gateway", status: "Pending" }).select(SECRET_FIELDS).lean();

// The history entry of a gateway outcome is the student's: it is their payment.
const asStudent = (settlement) => ({ _id: settlement.student });

// Would the hours and courses still apply? Runs the real activation inside a transaction that is always rolled back,
// so the student is never charged for something that can't be given.
async function assertCanActivate(requestId) {
  const rollBack = new Error("dry run");
  try {
    await transaction(async (session) => {
      await activate(await Request.findById(requestId).session(session), session);
      throw rollBack;
    });
  } catch (error) {
    if (error !== rollBack) throw error;
  }
}

// -> { redirectUrl }. `user` is the Advising Student; the caller has not checked anything yet.
async function start(user, id) {
  await reconcileOwn(user, id);
  const request = await owned(id, user, null);
  unsettled(request);
  await price(request, null);
  if (request.settlementOption !== "Pay Now") throw httpError(409, "Confirm Pay Now first");

  const open = await pendingAttempt(id);
  if (open?.gatewayCheckoutUrl) return { redirectUrl: open.gatewayCheckoutUrl }; // go on with the page already open
  if (await Settlement.exists({ request: id, status: { $in: ["Pending", "Paid", "Deferred"] } })) {
    throw httpError(409, "A payment or deferred charge already exists");
  }
  await assertCanActivate(request._id);

  const attemptId = new (require("mongoose").Types.ObjectId)();
  const token = crypto.randomBytes(24).toString("hex");
  const back = `${config.apiPublicUrl}${RETURN_PATH}?attempt=${attemptId}&token=${token}`;
  const checkout = await Gateway.createCheckout({
    amount: request.totalCost,
    description: "Extra credit hours",
    reference: String(attemptId),
    successUrl: back,
    cancelUrl: `${back}&cancelled=1`,
  });

  try {
    await transaction(async (session) => {
      const fresh = await owned(id, user, session);
      unsettled(fresh);
      if (await Settlement.exists({ request: id, status: { $in: ["Pending", "Paid", "Deferred"] } }).session(session)) {
        throw httpError(409, "A payment or deferred charge already exists");
      }
      await Settlement.create([{
        _id: attemptId, request: fresh._id, student: fresh.student, method: "Gateway", amount: fresh.totalCost, status: "Pending",
        gatewaySessionId: checkout.id, gatewayReturnToken: token, gatewayCheckoutUrl: checkout.url,
      }], { session });
      // Saving the request here also makes two simultaneous starts collide, so only one of them can add an attempt.
      fresh.events.push(event("Card payment started", user, fresh));
      await fresh.save({ session });
    });
  } catch (error) {
    // The attempt was not saved, so its page must not stay payable.
    await Gateway.expireCheckout(checkout.id).catch(() => {});
    throw error;
  }
  return { redirectUrl: checkout.url };
}

// Pending -> Failed or Cancelled, once. `reason` is shown on the attempt. Returns false when someone else already
// moved the attempt on.
async function closeAttempt(settlement, status, action, reason) {
  const closed = await transaction(async (session) => {
    const attempt = await Settlement.findOneAndUpdate(
      { _id: settlement._id, status: "Pending" },
      { $set: { status, ...(reason ? { failureReason: reason } : {}) } },
      { returnDocument: "after", session }
    );
    if (!attempt) return false;
    const request = await Request.findById(settlement.request).session(session);
    if (request) {
      // A request that was settled or reversed meanwhile keeps its own status; the attempt is still closed.
      if (request.coordinatorDecision === "Approved" && !["Paid", "Deferred to Next Installment", "Refunded"].includes(request.settlementStatus)) {
        request.settlementStatus = status;
      }
      request.events.push(event(action, asStudent(settlement), request, reason));
      await request.save({ session });
    }
    return true;
  });
  if (closed && status === "Failed") await Notifications.notifyPaymentFailed(settlement.student); // req 117
}

// Stripe says the money was taken: apply the hours, or give the money back.
async function settlePaid(settlement, checkout) {
  try {
    const matches = checkout.reference === String(settlement._id)
      && checkout.amountMinor === Gateway.toMinorUnits(settlement.amount) && checkout.currency === Gateway.CURRENCY;
    if (!matches) throw httpError(409, "The amount paid does not match this payment attempt");

    const applied = await transaction(async (session) => {
      const attempt = await Settlement.findOneAndUpdate(
        { _id: settlement._id, status: "Pending" },
        { $set: { status: "Paid", transactionReference: checkout.paymentId } },
        { returnDocument: "after", session }
      );
      if (!attempt) return false; // another return or read already handled it
      const request = await Request.findById(settlement.request).session(session);
      if (!request) throw httpError(409, "The request of this payment no longer exists");
      unsettled(request);
      await activate(request, session);
      request.settlementStatus = "Paid";
      request.events.push(event("Card payment succeeded", asStudent(settlement), request));
      await request.save({ session });
      return true;
    });
    if (applied) await Notifications.notifyPaymentReceived(settlement.student, settlement.amount);
  } catch (error) {
    // Anything but a rule saying no (a database hiccup, say) leaves the attempt Pending, to be tried again. The
    // eligibility rules answer 400 and 404 as well as 409, and all of them mean the hours cannot be given.
    if (!(error.statusCode >= 400 && error.statusCode < 500)) throw error;
    await Gateway.refundPayment(checkout.paymentId, String(settlement._id)); // if this fails it stays Pending and is retried
    await closeAttempt(settlement, "Failed", "Card payment refunded: the hours could not be applied",
      `The card payment was refunded because the hours could not be applied: ${error.message}`);
  }
}

// Record what Stripe says happened to one Pending attempt (loaded with its gateway fields).
async function sync(settlement) {
  if (!settlement || settlement.status !== "Pending" || !settlement.gatewaySessionId) return;
  const checkout = await Gateway.readCheckout(settlement.gatewaySessionId);
  if (checkout.state === "paid") return settlePaid(settlement, checkout);
  if (checkout.state === "expired") {
    return closeAttempt(settlement, checkout.declined ? "Failed" : "Cancelled",
      checkout.declined ? "Card payment failed" : "Card payment cancelled",
      checkout.declined ? "The card was declined on the gateway page" : undefined);
  }
}

// Called by reads and before a new payment. A gateway that can't be reached must not break them: it is tried again
// on the next read.
async function reconcile(requestId) {
  if (!require("mongoose").isObjectIdOrHexString(requestId)) return;
  try {
    await sync(await pendingAttempt(requestId));
  } catch (error) {
    console.error(`Could not check a pending card payment of extra-hours request ${requestId}: ${error.message}`);
  }
}

// The same for a student about to change their request: only after it is known to be theirs (403 / 404 otherwise).
async function reconcileOwn(user, id) {
  await owned(id, user, null);
  await reconcile(id);
}

// The attempt a gateway return belongs to, only when its secret token matches; else null.
async function findReturningAttempt(attemptId, token) {
  if (typeof attemptId !== "string" || !require("mongoose").isObjectIdOrHexString(attemptId) || typeof token !== "string") return null;
  const attempt = await Settlement.findOne({ _id: attemptId, method: "Gateway" }).select(SECRET_FIELDS).lean();
  if (!attempt?.gatewayReturnToken) return null;
  const expected = Buffer.from(attempt.gatewayReturnToken);
  const received = Buffer.from(token);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received) ? attempt : null;
}

// The student pressed "back" on the gateway page. A page that turns out to be paid already is not cancelled: expiring
// it fails, and sync records the payment.
async function cancel(attempt) {
  if (attempt.status !== "Pending") return;
  await Gateway.expireCheckout(attempt.gatewaySessionId).catch(() => {});
  await sync(attempt);
}

module.exports = { start, sync, cancel, reconcile, reconcileOwn, findReturningAttempt };
