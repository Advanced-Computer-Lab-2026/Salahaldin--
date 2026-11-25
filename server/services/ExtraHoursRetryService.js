/** Requirement 93: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");
const Gateway = require("./ExtraHoursGatewayService");

async function retry(user,id) {
  await Gateway.reconcileOwn(user,id);
  const request=await owned(id,user,null); unsettled(request);
  if(request.settlementOption!=="Pay Now") throw httpError(409,"Confirm Pay Now before retrying");
  const last=await Settlement.findOne({request:id,student:user._id,method:"Gateway"}).sort({createdAt:-1,_id:-1}).lean();
  if(!last || !["Failed","Cancelled"].includes(last.status)) throw httpError(409,"Only a failed or cancelled gateway payment can be retried");
  if(await Settlement.exists({request:id,status:{$in:["Pending","Paid","Deferred"]}})) throw httpError(409,"Another settlement is active; it cannot be retried");
  return Gateway.start(user,id); // checks the price and eligibility again, and answers { redirectUrl }
}

module.exports = { retry };
