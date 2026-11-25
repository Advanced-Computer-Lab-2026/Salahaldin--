/** Requirement 91-92: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");
const { activate } = require("./ExtraHoursActivationService");
const Gateway = require("./ExtraHoursGatewayService");

async function settle(user,id,method) {
  if (!["Wallet","Gateway","Deferred"].includes(method)) throw httpError(400,"method must be Wallet or Gateway");
  // Card (req 91): answers { redirectUrl } to the sandbox gateway; the result is recorded when the gateway has it.
  if(method==="Gateway") return Gateway.start(user,id);
  await Gateway.reconcileOwn(user,id); // an expired or paid card attempt is recorded before anything else is charged
  const result=await transaction(async session=>{
    const request=await owned(id,user,session); unsettled(request); await price(request,session);
    const option=method==="Deferred"?"Next Installment":"Pay Now";
    if(request.settlementOption!==option) throw httpError(409,`Confirm ${option} first`);
    if(await Settlement.exists({request:id,status:{$in:["Pending","Paid","Deferred"]}}).session(session)) throw httpError(409,"A payment or deferred charge already exists");
    const installment=method==="Deferred"?await Dependencies.nextInstallment(session):null;
    const reference=crypto.randomUUID();
    let wallet=null;
    if(method==="Wallet") {
      wallet=await User.findOneAndUpdate({_id:user._id,isActive:true,walletBalance:{$gte:request.totalCost}},{$inc:{walletBalance:-request.totalCost}}, {returnDocument:"after",session});
      if(!wallet) throw httpError(409,"Insufficient wallet balance");
    }
    const [settlement]=await Settlement.create([{request:request._id,student:request.student,method,amount:request.totalCost,
      status:method==="Deferred"?"Deferred":"Paid",...(installment?{deferredChargeReference:`TERM-${installment.id}-${reference}`,installmentLabel:installment.label}:{transactionReference:`WALLET-${reference}`})}],{session});
    if(wallet) await Ledger.create([{student:user._id,type:"Debit",amount:request.totalCost,relatedSettlement:settlement._id,balanceAfter:wallet.walletBalance}],{session});
    await activate(request,session);
    request.settlementStatus=method==="Deferred"?"Deferred to Next Installment":"Paid";
    request.events.push(event(method==="Deferred"?"Charge deferred":"Wallet payment succeeded",user,request));
    await request.save({session});
    return {request,settlement};
  });
  if(method==="Deferred") await Notifications.notifyDeferredCharge(user._id,result.settlement.amount,result.settlement.installmentLabel);
  else await Notifications.notifyPaymentReceived(user._id,result.settlement.amount);
  return result;
}

module.exports = { settle };
