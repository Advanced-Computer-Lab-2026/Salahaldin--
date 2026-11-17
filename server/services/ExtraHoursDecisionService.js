/** Requirement 87: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");

async function decide(user, id, body) {
  if (user.role !== "Coordinator") throw httpError(403, "Only Coordinators may decide requests");
  const { decision, responseNote } = readDecision(body, ["Approved", "Rejected"]);
  requireObjectId(id, "extra-hours request ID");
  const result = await transaction(async session => {
    const request = await Request.findById(id).session(session);
    if (!request) throw httpError(404, "Extra-hours request not found");
    if (request.coordinatorDecision !== "Pending" || request.settlementOption || request.settlementStatus) throw httpError(409, "Request is no longer awaiting a decision");
    const { schedule, term } = await scope(request, session);
    if (decision === "Approved") {
      const calculated = await Eligibility.evaluate({ studentId: request.student, schedule, term,
        courses: request.courses.map(c => ({ course: String(c.course), hours: c.hours })), excludingRequestId: request._id, session });
      request.courses = calculated.courses; request.itemizedCost = calculated.itemizedCost;
      request.totalCost = calculated.totalCost; request.eligibilityChecks = calculated.eligibilityChecks;
      request.settlementStatus = "Awaiting Payment Choice";
      schedule.status = "Awaiting Payment Choice";
    } else schedule.status = request.scheduleStatusBefore || (schedule.readyForReviewAt ? "Ready for Student Review" : "Draft");
    request.coordinatorDecision = decision; request.responseNote = responseNote;
    request.respondedBy = user._id; request.respondedAt = new Date();
    request.events.push(event(decision, user, request, responseNote));
    await request.save({ session }); await schedule.save({ session });
    return request;
  });
  await Notifications.notifyExtraHoursDecision(result.student, decision === "Approved", result.totalCost);
  return result;
}

module.exports = { decide };
