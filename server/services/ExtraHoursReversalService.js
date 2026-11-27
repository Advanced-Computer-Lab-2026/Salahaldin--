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
 * - The courses that paying or deferring added to the student's draft (req 91-92) are taken out again while the
 *   schedule is not Processed, and any seats an Advisor already assigned for them are released. A Processed schedule
 *   has applied them, so it is left as it is.
 * - The record keeps who reversed it and when (reversedBy, reversedAt), and the wallet credit points back to it.
 *
 * Everything runs in one transaction; the student is notified after it commits.
 */
const { Request, Schedule, User, Notifications, httpError, requireObjectId, transaction, event } = require("./ExtraHoursWorkflowCommonService");
const Settlement = require("../models/ExtraHoursSettlement");
const WalletTransaction = require("../models/WalletTransaction");
const { releaseSeats } = require("./CapacityService");

// Statuses a draft keeps when courses are taken out; any other unprocessed status goes back to Draft, because the
// schedule the student or Coordinator was looking at has changed (as when req 91-92 add the courses).
const DRAFT_STATUSES = ["Not Started", "Draft", "Reopened"];

// Takes the request's courses back out of its draft, releasing their seats. Returns the removed course ids.
// Nothing to do for a request with no draft recorded (e.g. older seeded requests) or a Processed schedule.
async function removeUnappliedAdditions(request, session) {
  if (!request.schedule) return [];
  const schedule = await Schedule.findOne({ _id: request.schedule, student: request.student }).session(session);
  if (!schedule || schedule.status === "Processed") return [];

  const requested = new Set(request.courses.map((entry) => String(entry.course)));
  const removed = schedule.courses.filter((entry) => requested.has(String(entry.course)));
  if (removed.length === 0) return [];

  for (const entry of removed) {
    for (const assigned of entry.slots || []) {
      if (!entry.offering || !assigned.slotId) throw httpError(409, "A course to remove has a slot without an offering");
      // Part of the transaction: if anything later fails, the seat goes back to the student.
      if (!(await releaseSeats(entry.offering, assigned.slotId, 1, { session }))) {
        throw httpError(409, "A slot's seat count does not match the schedule; nothing was reversed");
      }
    }
  }
  schedule.courses = schedule.courses.filter((entry) => !requested.has(String(entry.course)));
  if (!DRAFT_STATUSES.includes(schedule.status)) schedule.status = "Draft";
  // Its courses changed, so the student has not reviewed this version: it must be marked Ready again (req 80)
  // before it can be processed (req 81).
  schedule.readyForReviewAt = undefined;
  schedule.studentConfirmedAt = undefined;
  await schedule.save({ session });
  return removed.map((entry) => entry.course);
}

async function refund(settlement, request, user, session) {
  if (!(settlement.amount > 0)) throw httpError(409, "This payment has no amount to refund");
  const now = new Date();
  // Paid -> Refunded only if it is still Paid: a refund that raced this one leaves nothing to refund.
  const refunded = await Settlement.findOneAndUpdate(
    { _id: settlement._id, status: "Paid" },
    { $set: { status: "Refunded", reversedBy: user._id, reversedAt: now } },
    { returnDocument: "after", session }
  );
  if (!refunded) throw httpError(409, "This payment was already refunded");

  const student = await User.findOneAndUpdate(
    { _id: settlement.student },
    { $inc: { walletBalance: settlement.amount } },
    { returnDocument: "after", session }
  );
  if (!student) throw httpError(409, "The student of this payment no longer exists");
  await WalletTransaction.create(
    [{ student: student._id, type: "Credit", amount: settlement.amount, relatedSettlement: settlement._id, balanceAfter: student.walletBalance, date: now }],
    { session }
  );

  request.settlementStatus = "Refunded";
  request.events.push(event("Payment refunded", user, request)); // req 95
  await request.save({ session });
  const removedCourseIds = await removeUnappliedAdditions(request, session);
  return { kind: "refund", student: student._id, amount: settlement.amount, removedCourseIds };
}

async function cancelDeferredCharge(settlement, request, user, session) {
  // Deferred -> Cancelled only if it is still Deferred, so the same charge is never cancelled twice.
  const cancelled = await Settlement.findOneAndUpdate(
    { _id: settlement._id, status: "Deferred" },
    { $set: { status: "Cancelled", reversedBy: user._id, reversedAt: new Date() } },
    { returnDocument: "after", session }
  );
  if (!cancelled) throw httpError(409, "This deferred charge was already cancelled");

  request.settlementStatus = "Cancelled";
  request.events.push(event("Deferred charge cancelled", user, request)); // req 95
  await request.save({ session });
  const removedCourseIds = await removeUnappliedAdditions(request, session);
  return { kind: "cancel", student: settlement.student, amount: settlement.amount, installmentLabel: settlement.installmentLabel, removedCourseIds };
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
