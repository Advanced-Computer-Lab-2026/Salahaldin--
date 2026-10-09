/**
 * Read-only helpers for Req. 52's pending-request filter.
 */

const SlotChangeRequest = require("../models/SlotChangeRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const ExitExamRequest = require("../models/ExitExamRequest");
const GraduationPlan = require("../models/GraduationPlan");

const PENDING_REQUEST_TYPES = [
  "Slot Change",
  "Extra Hours",
  "Mandatory Course Removal",
  "Exit Exam",
  "Graduation Plan",
];

const PENDING_REQUESTS = {
  "Slot Change": { model: SlotChangeRequest, filter: { status: "Pending" } },
  "Extra Hours": { model: ExtraHoursRequest, filter: { coordinatorDecision: "Pending" } },
  "Mandatory Course Removal": { model: MandatoryCourseRemovalRequest, filter: { status: "Pending" } },
  "Exit Exam": { model: ExitExamRequest, filter: { status: "Pending" } },
  "Graduation Plan": { model: GraduationPlan, filter: { status: "Submitted" } },
};

async function findStudentIdsByPendingRequestType(type) {
  const definition = PENDING_REQUESTS[type];
  if (!definition) return [];

  const requests = await definition.model.find(definition.filter).select("student").lean();
  return requests.map((request) => request.student).filter(Boolean);
}

// req 52 follow-up: batch version of the above, for listing rather than filtering — one query
// per request type (same query-count regardless of list size), returning which pending types
// apply to each of the given students, so the directory can show it as a column.
async function computePendingRequestTypes(studentIds) {
  const result = new Map(studentIds.map((id) => [String(id), []]));
  if (studentIds.length === 0) return result;
  await Promise.all(
    Object.entries(PENDING_REQUESTS).map(async ([type, { model, filter }]) => {
      const requests = await model.find({ ...filter, student: { $in: studentIds } }).select("student").lean();
      for (const request of requests) {
        const id = String(request.student);
        if (result.has(id)) result.get(id).push(type);
      }
    })
  );
  return result;
}

module.exports = {
  PENDING_REQUEST_TYPES,
  findStudentIdsByPendingRequestType,
  computePendingRequestTypes,
};
