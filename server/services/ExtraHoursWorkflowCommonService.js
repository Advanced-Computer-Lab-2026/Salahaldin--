/** Shared request scope, transactions, ownership and cost checks for the assigned extra-hours requirements. */
const mongoose = require("mongoose");
const crypto = require("node:crypto");
const Request = require("../models/ExtraHoursRequest");
const Schedule = require("../models/AdvisingStudentSchedule");
const Term = require("../models/AcademicTerm");
const Course = require("../models/Course");
const Offering = require("../models/CourseOffering");
const User = require("../models/User");
const Settlement = require("../models/ExtraHoursSettlement");
const Ledger = require("../models/WalletTransaction");
const Eligibility = require("./ExtraHoursEligibilityService");
const Dependencies = require("./ExtraHoursDependencyService");
const Notifications = require("./NotificationService");
const { httpError, requireObjectId, readDecision } = require("./RequestReviewService");

const event = (action, actor, request, note) => ({ action, actor: actor._id, at: new Date(),
  coordinatorDecision: request.coordinatorDecision, settlementStatus: request.settlementStatus,
  settlementOption: request.settlementOption, ...(note ? { note } : {}) });
async function transaction(work) {
  const session = await mongoose.startSession();
  try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; }
  finally { await session.endSession(); }
}

async function owned(id, user, session, staff = false) {
  requireObjectId(id, "extra-hours request ID");
  const filter = { _id: id };
  if (user.role === "AdvisingStudent") filter.student = user._id;
  else if (staff && user.role === "Advisor") filter.requestedBy = user._id;
  else if (!(staff && user.role === "Coordinator")) throw httpError(403, "Not authorized");
  const request = await Request.findOne(filter).session(session);
  if (!request) throw httpError(404, "Extra-hours request not found");
  return request;
}

async function scope(request, session) {
  if (!request.schedule || !request.academicTerm) throw httpError(409, "Legacy request has no schedule/term scope; reconcile it before settlement");
  const [schedule, term] = await Promise.all([
    Schedule.findOne({ _id: request.schedule, student: request.student, academicTerm: request.academicTerm }).session(session),
    Term.findById(request.academicTerm).session(session).lean(),
  ]);
  if (!schedule || !term) throw httpError(409, "Request references a missing schedule or academic term");
  if (["Processed", "Not Started"].includes(schedule.status)) throw httpError(409, "Schedule cannot accept extra hours in its current state");
  return { schedule, term };
}

async function price(request, session) {
  const valid = n => Number.isFinite(n) && n > 0;
  if (!valid(request.totalCost) || !request.itemizedCost.length || request.courses.length !== request.itemizedCost.length) throw httpError(409, "Approved cost snapshot is incomplete");
  let total = 0; const seen = new Set();
  for (const line of request.itemizedCost) {
    const key = String(line.course), item = request.courses.find(c => String(c.course) === key);
    if (seen.has(key) || !item || item.hours !== line.hours || !valid(line.hours) || !valid(line.ratePerHour) || !valid(line.subtotal)
      || Math.abs(line.subtotal-line.hours*line.ratePerHour) > 0.000001) throw httpError(409, "Approved cost snapshot is inconsistent");
    seen.add(key); total += line.subtotal;
  }
  if (Math.abs(total-request.totalCost)>0.000001) throw httpError(409, "Approved total does not match its itemized cost");
  if (await Course.countDocuments({ _id: { $in: [...seen] } }).session(session) !== seen.size) throw httpError(409, "Approved cost references a missing course");
}

function approved(request) {
  if (request.coordinatorDecision !== "Approved") throw httpError(409, "Request is not approved");
}

function unsettled(request) {
  approved(request);
  if (["Paid", "Deferred to Next Installment", "Refunded"].includes(request.settlementStatus)
    || (request.settlementStatus === "Cancelled" && request.settlementOption !== "Pay Now")) throw httpError(409, "Request is already settled or reversed");
}

module.exports = { Request, Schedule, Term, Course, Offering, User, Settlement, Ledger, Eligibility, Dependencies, Notifications, crypto, httpError, requireObjectId, readDecision, event, transaction, owned, scope, price, approved, unsettled };
