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

module.exports = {
  PENDING_REQUEST_TYPES,
  findStudentIdsByPendingRequestType,
};
