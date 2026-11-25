/** Requirement 90: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");

async function choose(user, id, option) {
  if (!["Pay Now", "Next Installment"].includes(option)) throw httpError(400, "option must be Pay Now or Next Installment");
  await require("./ExtraHoursGatewayService").reconcileOwn(user,id); // an expired card attempt must not keep blocking the choice
  return transaction(async session => {
    const request = await owned(id,user,session); unsettled(request); await price(request,session);
    if (await Settlement.exists({ request: id, status: "Pending" }).session(session)) throw httpError(409, "A gateway payment is still pending");
    if (request.settlementOption === option) return request;
    request.settlementOption = option;
    request.events.push(event("Payment choice confirmed",user,request));
    await request.save({ session }); return request;
  });
}

module.exports = { choose };
