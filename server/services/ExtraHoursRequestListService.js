/** Read-only request listing (req 84); prices and eligibility are stored snapshots. */
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const User = require("../models/User");
const Course = require("../models/Course");
const mongoose = require("mongoose");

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

// Req 86: validate only the documented filters; combine nonblank values with AND.
function requestFilters(query) {
  const filter = {};
  for (const key of ["advisorId", "coordinatorDecision", "settlementOption", "settlementStatus"]) {
    const value = query[key];
    if (value === undefined) continue;
    if (typeof value !== "string") {
      throw Object.assign(new Error(`${key} must be a single value`), { statusCode: 400 });
    }
    const text = value.trim();
    if (!text) continue;
    if (key === "advisorId") {
      if (!mongoose.isObjectIdOrHexString(text)) {
        throw Object.assign(new Error("advisorId must be a valid Advisor ID"), { statusCode: 400 });
      }
      filter.requestedBy = text;
    } else {
      if (!ExtraHoursRequest.schema.path(key).enumValues.includes(text)) {
        throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
      }
      filter[key] = text;
    }
  }
  return filter;
}

module.exports = { readRequests, findStudentIds, requestFilters };
