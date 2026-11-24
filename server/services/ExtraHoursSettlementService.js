/** Requirement 91-92: scoped feature operations. */
const { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled } = require("./ExtraHoursWorkflowCommonService");

async function activate(request, session) {
  const { schedule, term } = await scope(request,session);
  const student = await User.findById(request.student).session(session).lean();
  if (!student?.isActive || require("./CreditHoursService").isOnProbation(student)) throw httpError(409, "Student is inactive or on probation");
  // Recheck mutable academic/draft eligibility before charging; retain the approved prices.
  await Eligibility.evaluate({ studentId: request.student, schedule, term, session, excludingRequestId: request._id,
    courses: request.courses.map(c => ({ course: String(c.course), hours: c.hours })) });
  const existing = new Set(schedule.courses.map(c=>String(c.course)));
  const transcript = await require("../models/TranscriptEntry").find({ student: request.student }).session(session).populate("course").lean();
  const classification = require("./AcademicRecordsService").classifyResults(transcript);
  const courses = await Course.find({ _id: { $in: [...existing, ...request.courses.map(c=>c.course)] } }).session(session).lean();
  const map = new Map(courses.map(c=>[String(c._id),c]));
  let total = 0;
  for (const id of existing) { const c=map.get(id); if(!c || !Number.isFinite(c.creditHours)) throw httpError(409,"Draft course data is invalid"); total+=c.creditHours; }
  for (const entry of request.courses) {
    const key=String(entry.course), c=map.get(key);
    if (!c || c.creditHours !== entry.hours || classification.passedCourseIds.has(key) || !c.facultyMajor.includes(student.major)
      || !c.offeringSeason.includes(term.season) || c.prerequisites.some(p=>!classification.passedCourseIds.has(String(p)))) throw httpError(409,"Requested course is no longer eligible");
    if (!existing.has(key)) {
      const offers = await Offering.find({ course: entry.course, academicTerm: term._id, publicationStatus: "Published" }).session(session).lean();
      if (offers.length !== 1 || !offers[0].eligibleGroups.some(g=>g.major===student.major && g.semester<=student.currentSemester)) throw httpError(409,"Requested course offering is no longer eligible");
      total+=c.creditHours; existing.add(key);
      // Task 76 assigns available slots. TODO: awaiting task 81 — processing validates/finalizes them.
      // Adding a course here reserves no seats and must never invent a slot assignment.
      schedule.courses.push({ course: c._id, offering: offers[0]._id, slots: [], isMandatory: classification.byCourse.has(key) });
    }
  }
  if (total>34) throw httpError(409,"Activation would exceed the 34-hour maximum");
  if (schedule.bachelorProject?.included && schedule.bachelorProject.season===term.season) {
    const selected=[...existing].map(id=>map.get(id));
    if (selected.length>4 || selected.filter(c=>c.courseType==="Core").length>2 || selected.filter(c=>c.courseType==="Huma").length>2 || selected.some(c=>!["Core","Huma"].includes(c.courseType))) throw httpError(409,"Activated courses exceed bachelor-project course limits");
  }
  // A draft with newly activated courses still needs slots and Advisor review.
  schedule.status="Draft"; await schedule.save({ session });
}

async function settle(user,id,method) {
  if (!["Wallet","Gateway","Deferred"].includes(method)) throw httpError(400,"method must be Wallet or Gateway");
  if(method==="Gateway") {
    const request=await owned(id,user,null); unsettled(request); await price(request,null);
    if(request.settlementOption!=="Pay Now") throw httpError(409,"Confirm Pay Now first");
    return Dependencies.beginGatewayPayment();
  }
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
