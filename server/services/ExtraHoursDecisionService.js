/**
 * Requirement 87: the Coordinator approves or rejects an extra-hours request.
 * Approval confirms the eligibility rules and the itemized cost again (req 83's checks, as of now) and makes the
 * request available for the student to settle (Awaiting Payment Choice). It does NOT activate the hours or add the
 * courses to the schedule: that happens only once the student pays or defers (req 90-92).
 * Rejection puts the draft back to the status it had before the request. The student is told either way; on a
 * rejection the Advisor who sent the request is told too, with the Coordinator's note.
 */
const { Request, Schedule, User, Eligibility, Notifications, httpError, requireObjectId, transaction, event } = require("./ExtraHoursWorkflowCommonService");
const { readDecision } = require("./RequestReviewService");
const Term = require("../models/AcademicTerm");

// The term and the draft schedule the request was made for (req 83 stores both).
async function scope(request, session) {
  if (!request.schedule || !request.academicTerm) throw httpError(409, "This request has no term or schedule recorded, so it cannot be decided");
  const [schedule, term] = await Promise.all([
    Schedule.findOne({ _id: request.schedule, student: request.student, academicTerm: request.academicTerm }).session(session),
    Term.findById(request.academicTerm).session(session).lean(),
  ]);
  if (!schedule || !term) throw httpError(409, "Request references a missing schedule or academic term");
  if (["Processed", "Not Started"].includes(schedule.status)) throw httpError(409, "Schedule cannot accept extra hours in its current state");
  return { schedule, term };
}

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
      // Only a schedule an older request locked as "Pending Approval" moves on; a draft stays a draft.
      if (schedule.status === "Pending Approval") schedule.status = "Awaiting Payment Choice";
    } else if (schedule.status === "Pending Approval") {
      schedule.status = request.scheduleStatusBefore || (schedule.studentConfirmedAt ? "Ready to Process" : schedule.readyForReviewAt ? "Ready for Student Review" : "Draft");
    }
    request.coordinatorDecision = decision; request.responseNote = responseNote;
    request.respondedBy = user._id; request.respondedAt = new Date();
    request.events.push(event(decision, user, request, responseNote)); // req 95: "Approved" or "Rejected", with the note
    await request.save({ session }); await schedule.save({ session });
    return request;
  });
  await Notifications.notifyExtraHoursDecision(result.student, decision === "Approved", result.totalCost);
  if (decision === "Rejected") {
    // The Advisor who sent it learns it was rejected and why, so they can change the draft or ask again.
    const student = await User.findById(result.student).select("fullName").lean();
    await Notifications.notifyExtraHoursRequestRejected(result.requestedBy, student?.fullName || "a student", responseNote);
  }
  return result;
}

module.exports = { decide };
