/** Read-only request listing (req 84); prices and eligibility are stored snapshots. */
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const User = require("../models/User");
const Course = require("../models/Course");

async function readRequests(filter) {
  // TODO: awaiting tasks 83/87 — persist eligibility checks and the approved itemized cost.
  // Do not recalculate or invent missing approval data while listing requests.
  const requests = await ExtraHoursRequest.find(filter)
    .select("student requestedBy courses eligibilityChecks itemizedCost totalCost coordinatorDecision settlementOption settlementStatus responseNote respondedBy respondedAt createdAt updatedAt")
    .populate({ path: "student", model: User, select: "fullName gucEmail studentId" })
    .populate({ path: "requestedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "respondedBy", model: User, select: "fullName gucEmail" })
    .populate({ path: "courses.course", model: Course, select: "courseCode courseName creditHours" })
    .populate({ path: "itemizedCost.course", model: Course, select: "courseCode courseName creditHours" })
    .sort({ createdAt: -1, _id: -1 }).lean();
  return requests.map((request) => ({
    ...request,
    totalCost: request.totalCost ?? null,
    settlementOption: request.settlementOption ?? null,
    settlementStatus: request.settlementStatus ?? null,
    responseNote: request.responseNote ?? null,
    respondedBy: request.respondedBy ?? null,
    respondedAt: request.respondedAt ?? null,
  }));
}

// Req 85: exact university student ID, not a MongoDB ObjectId or a regular expression.
async function findStudentIds(studentId) {
  const students = await User.find({ studentId, role: "AdvisingStudent" }).select("_id").lean();
  return students.map((student) => student._id);
}

module.exports = { readRequests, findStudentIds };
