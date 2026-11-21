/** Requirement 95: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");

async function history(user,id) {
  const request=await owned(id,user,null,true);
  const settlements=await Settlement.find({request:id,student:request.student}).select("method status amount transactionReference deferredChargeReference installmentLabel createdAt updatedAt reversedAt").sort({createdAt:1,_id:1}).lean();
  // TODO: awaiting task 102 — append a reversal event while recording the refund/cancellation.
  return {requestId:request._id,coordinatorDecision:request.coordinatorDecision,settlementOption:request.settlementOption??null,
    settlementStatus:request.settlementStatus??null,events:request.events||[],historyComplete:!!request.events?.some(e=>e.action==="Submitted"),settlements};
}

module.exports = { history };
