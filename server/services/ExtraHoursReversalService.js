/**
 * Requirement 102: a Coordinator or Administrator reverses the charge of an approved extra-hours request that is being
 * cancelled (req 96: an approved request cannot be withdrawn, it goes through this cancellation or refund flow).
 *
 * - A paid charge (wallet or gateway) is refunded to the student's wallet, once: the record moves from Paid to
 *   Refunded in the same atomic step that checks it, so a second refund of the same record is refused.
 * - An unpaid deferred charge is cancelled: removed from the next installment, with no wallet credit, since nothing
 *   was paid. Like a refund, it happens once (Deferred -> Cancelled in one atomic step).
 * - Setting the request's settlementStatus to Refunded or Cancelled is what revokes its extra hours: eligibility counts
 *   only requests that are Paid or Deferred to Next Installment (ExtraHoursEligibilityService).
 * - The record keeps who reversed it and when (reversedBy, reversedAt), and the wallet credit points back to it.
 *
 * Everything runs in one transaction; the student is notified after it commits.
 */
const { Request, User, Notifications, httpError, requireObjectId, transaction } = require("./ExtraHoursWorkflowCommonService");
const Settlement = require("../models/ExtraHoursSettlement");
const WalletTransaction = require("../models/WalletTransaction");

async function refund(settlement, request, user, session) {
  if (!(settlement.amount > 0)) throw httpError(409, "This payment has no amount to refund");
  const now = new Date();
  // Paid -> Refunded only if it is still Paid: a refund that raced this one leaves nothing to refund.
  const refunded = await Settlement.findOneAndUpdate(
    { _id: settlement._id, status: "Paid" },
    { $set: { status: "Refunded", reversedBy: user._id, reversedAt: now } },
    { new: true, session }
  );
  if (!refunded) throw httpError(409, "This payment was already refunded");

  const student = await User.findOneAndUpdate(
    { _id: settlement.student },
    { $inc: { walletBalance: settlement.amount } },
    { new: true, session }
  );
  if (!student) throw httpError(409, "The student of this payment no longer exists");
  await WalletTransaction.create(
    [{ student: student._id, type: "Credit", amount: settlement.amount, relatedSettlement: settlement._id, balanceAfter: student.walletBalance, date: now }],
    { session }
  );

  request.settlementStatus = "Refunded";
  await request.save({ session });
  return { kind: "refund", student: student._id, amount: settlement.amount };
}

async function cancelDeferredCharge(settlement, request, user, session) {
  // Deferred -> Cancelled only if it is still Deferred, so the same charge is never cancelled twice.
  const cancelled = await Settlement.findOneAndUpdate(
    { _id: settlement._id, status: "Deferred" },
    { $set: { status: "Cancelled", reversedBy: user._id, reversedAt: new Date() } },
    { new: true, session }
  );
  if (!cancelled) throw httpError(409, "This deferred charge was already cancelled");

  request.settlementStatus = "Cancelled";
  await request.save({ session });
  return { kind: "cancel", student: settlement.student, amount: settlement.amount, installmentLabel: settlement.installmentLabel };
}

async function reverse(user, id) {
  requireObjectId(id, "financial record id");
  const result = await transaction(async (session) => {
    const settlement = await Settlement.findById(id).session(session);
    if (!settlement) throw httpError(404, "Financial record not found");
    const request = await Request.findById(settlement.request).session(session);
    if (!request || request.coordinatorDecision !== "Approved") {
      throw httpError(409, "Only the charge of an approved extra-hours request can be reversed");
    }
    if (settlement.status === "Paid") return refund(settlement, request, user, session);
    if (settlement.status === "Deferred") return cancelDeferredCharge(settlement, request, user, session);
    if (settlement.status === "Refunded") throw httpError(409, "This payment was already refunded");
    if (settlement.status === "Cancelled") throw httpError(409, "This deferred charge was already cancelled");
    throw httpError(409, `A ${settlement.status} record has no charge to reverse`);
  });

  if (result.kind === "refund") await Notifications.notifyRefund(result.student, result.amount);
  else await Notifications.notifyDeferredChargeCancelled(result.student, result.amount, result.installmentLabel);
  return result;
}

module.exports = { reverse };
