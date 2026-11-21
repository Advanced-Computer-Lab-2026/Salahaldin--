/** Requirement 94: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");

async function receipt(user,id) {
  const request=await owned(id,user,null); approved(request); await price(request,null);
  const deferred=request.settlementStatus==="Deferred to Next Installment";
  if(!deferred && request.settlementStatus!=="Paid") throw httpError(409,"No paid receipt or outstanding deferred confirmation is available");
  const rows=await Settlement.find({request:id,student:user._id,status:deferred?"Deferred":"Paid"}).lean();
  if(rows.length!==1 || rows[0].amount!==request.totalCost || (deferred?rows[0].method!=="Deferred"||!rows[0].installmentLabel||!rows[0].deferredChargeReference:!["Wallet","Gateway"].includes(rows[0].method)||!rows[0].transactionReference)) throw httpError(409,"Settlement evidence is incomplete or ambiguous");
  const student=await User.findById(user._id).select("fullName studentId").lean();
  return {kind:deferred?"Deferred-payment confirmation":"Paid receipt",requestId:String(request._id),student,settlement:rows[0]};
}

module.exports = { receipt };
