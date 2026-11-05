/** Req 88: authorized reads of request details and the stored approval cost snapshot. */
const mongoose = require("mongoose");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const User = require("../models/User");
const Course = require("../models/Course");

function fail(statusCode, message) { throw Object.assign(new Error(message), { statusCode }); }

function validateCost(request) {
  const valid = (value) => Number.isFinite(value) && value >= 0;
  if (!request.itemizedCost?.length || !valid(request.totalCost)) {
    fail(409, "Approved request has an incomplete itemized cost snapshot");
  }
  let total = 0;
  for (const line of request.itemizedCost) {
    if (!line.course || !line.course.courseCode || !line.course.courseName
      || !valid(line.hours) || !valid(line.ratePerHour) || !valid(line.subtotal)
      || Math.abs(line.hours * line.ratePerHour - line.subtotal) > 0.000001) {
      fail(409, "Approved request has missing course data or inconsistent itemized costs");
    }
    total += line.subtotal;
  }
  if (Math.abs(total - request.totalCost) > 0.000001) fail(409, "Approved request total does not match its itemized cost");
}

async function readRequest(id, viewer) {
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) fail(400, "Invalid extra-hours request ID");
  const filter = { _id: id };
  if (viewer.role === "AdvisingStudent") filter.student = viewer._id;
  else if (viewer.role === "Advisor") filter.requestedBy = viewer._id;
  else if (viewer.role !== "Coordinator") fail(403, "Not authorized");
  const request = await ExtraHoursRequest.findOne(filter)
    .select("student requestedBy courses eligibilityChecks itemizedCost totalCost coordinatorDecision settlementOption settlementStatus responseNote respondedBy respondedAt createdAt updatedAt")
    .populate({ path: "student", model: User, select: "fullName gucEmail studentId" })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "courses.course", model: Course, select: "courseCode courseName creditHours" })
    .populate({ path: "itemizedCost.course", model: Course, select: "courseCode courseName creditHours" })
    .lean();
  if (!request) fail(404, "Extra-hours request not found");
  if (viewer.role === "AdvisingStudent" && request.coordinatorDecision !== "Approved") {
    fail(409, "This extra-hours request has not been approved");
  }
  // TODO: awaiting tasks 83/87 — persist request details and the confirmed itemized cost snapshot.
  // Display approved prices as recorded; do not recompute rates from today's course catalogue.
  if (request.coordinatorDecision === "Approved") validateCost(request);
  return {
    ...request,
    totalCost: request.totalCost ?? null,
    settlementOption: request.settlementOption ?? null,
    settlementStatus: request.settlementStatus ?? null,
    responseNote: request.responseNote ?? null,
    respondedBy: request.respondedBy ?? null,
    respondedAt: request.respondedAt ?? null,
  };
}

module.exports = { readRequest };
