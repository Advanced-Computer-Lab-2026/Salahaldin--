/** Requirement 95: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");

async function history(user,id) {
  await owned(id,user,null,true); // authorize before the gateway is asked anything
  await require("./ExtraHoursGatewayService").reconcile(id);
  const request=await owned(id,user,null,true);
  const settlements=await Settlement.find({request:id,student:request.student}).select("method status amount transactionReference deferredChargeReference installmentLabel createdAt updatedAt reversedAt").sort({createdAt:1,_id:1}).lean();
  // Events are pushed where each change happens: submit (req 83), decision (req 87), withdrawal (req 96), payment choice
  // and settlement (req 90-93) and reversal (req 102). Requests made before that have only what was recorded then, so
  // historyComplete (it has its "Submitted" entry) stays false for them; nothing is invented.
  await request.populate({ path: "events.actor", model: User, select: "fullName role" }); // never more of the user
  return {requestId:request._id,coordinatorDecision:request.coordinatorDecision,settlementOption:request.settlementOption??null,
    settlementStatus:request.settlementStatus??null,events:request.events||[],historyComplete:!!request.events?.some(e=>e.action==="Submitted"),settlements};
}

module.exports = { history };
