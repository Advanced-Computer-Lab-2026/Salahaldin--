/**
 * services/WorkflowStatusService.js
 *
 * The one place that works out a student's scheduling workflow status and
 * "blocking step" (req 6-8, 50-52). Both values are COMPUTED when read from
 * the schedule and request documents, never stored, and Advisors never
 * overwrite them by hand (req 6).
 *
 * Normal Student statuses: Schedule Assigned, Swap Request Open, Swap
 * Completed, Swap Withdrawn, Swap Expired. "Schedule Not Assigned" is added
 * for a student with no schedule yet, because the sheet has no value for it.
 *
 * Advising Student statuses: Not Started, Draft, Ready for Student Review,
 * Change Request Pending, Pending Approval, Awaiting Payment Choice,
 * Deferred to Next Installment, Ready to Process, Processed, Reopened.
 *
 * The blocking step is a short "who must act next" label from
 * BLOCKING_STEPS, or "None" when nothing is waiting. The status-to-step
 * mapping lives in one table per student type below, so the team can change
 * a rule in one place.
 *
 * Main entry point: computeForStudents(students) does one query per
 * collection for the whole list (no per-student queries) and returns a Map
 * of student _id string -> { status, blockingStep, lastUpdate, academicTerm,
 * groupNumber }. groupNumber is the Normal Student's current schedule group
 * (req 30 follow-up); it is always null for an Advising Student.
 */

const AcademicTerm = require("../models/AcademicTerm");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const SwapRequest = require("../models/SwapRequest");
const SlotChangeRequest = require("../models/SlotChangeRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");

const NORMAL_STATUSES = [
  "Schedule Not Assigned",
  "Schedule Assigned",
  "Swap Request Open",
  "Swap Completed",
  "Swap Withdrawn",
  "Swap Expired",
];

const ADVISING_STATUSES = [
  "Not Started",
  "Draft",
  "Ready for Student Review",
  "Change Request Pending",
  "Pending Approval",
  "Awaiting Payment Choice",
  "Deferred to Next Installment",
  "Ready to Process",
  "Processed",
  "Reopened",
];

const NO_BLOCK = "None";

const BLOCKING_STEPS = [
  NO_BLOCK,
  "Waiting for a schedule to be assigned",
  "Waiting for a swap partner",
  "Advisor must start the schedule",
  "Advisor must finish the draft",
  "Student must review the schedule",
  "Advisor must answer a slot change request",
  "Coordinator must approve extra hours",
  "Student must choose a payment option",
  "Student must pay the next installment",
  "Coordinator must process the schedule",
  "Advisor must update the reopened schedule",
];

// status -> blocking step (Normal Students)
const NORMAL_BLOCK = {
  "Schedule Not Assigned": "Waiting for a schedule to be assigned",
  "Schedule Assigned": NO_BLOCK,
  "Swap Request Open": "Waiting for a swap partner",
  "Swap Completed": NO_BLOCK,
  "Swap Withdrawn": NO_BLOCK,
  "Swap Expired": NO_BLOCK,
};

// status -> blocking step (Advising Students)
const ADVISING_BLOCK = {
  "Not Started": "Advisor must start the schedule",
  Draft: "Advisor must finish the draft",
  "Ready for Student Review": "Student must review the schedule",
  "Change Request Pending": "Advisor must answer a slot change request",
  "Pending Approval": "Coordinator must approve extra hours",
  "Awaiting Payment Choice": "Student must choose a payment option",
  "Deferred to Next Installment": "Student must pay the next installment",
  "Ready to Process": "Coordinator must process the schedule",
  Processed: NO_BLOCK,
  Reopened: "Advisor must update the reopened schedule",
};

const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };

// The current term: the latest one that has already started, else the latest one overall.
async function getCurrentTerm() {
  const terms = await AcademicTerm.find().lean();
  if (terms.length === 0) return null;
  const now = new Date();
  const rank = (t) => (t.termStart ? new Date(t.termStart).getTime() : t.year * 10 + SEASON_ORDER[t.season]);
  const sorted = terms.sort((a, b) => rank(b) - rank(a));
  return sorted.find((t) => t.termStart && new Date(t.termStart) <= now) || sorted[0];
}

const newest = (docs) => docs.reduce((a, b) => (!a || new Date(b.updatedAt) > new Date(a.updatedAt) ? b : a), null);

function normalStatus(schedule, swaps) {
  if (!schedule) return "Schedule Not Assigned";
  const latest = newest(swaps);
  if (latest) {
    if (latest.status === "Open") return "Swap Request Open";
    if (latest.status === "Completed") return "Swap Completed";
    if (latest.status === "Withdrawn") return "Swap Withdrawn";
    if (latest.status === "Expired") return "Swap Expired";
  }
  return "Schedule Assigned";
}

function advisingStatus(schedule, slotChanges, extraHours) {
  if (!schedule) return "Not Started";
  const base = schedule.status;
  // Only these stages can be moved along by a request; the other statuses are final for the step.
  if (base === "Processed" || base === "Not Started") return base;

  const live = extraHours.filter((r) => r.coordinatorDecision !== "Rejected" && r.coordinatorDecision !== "Withdrawn");
  const latest = newest(live);
  // A draft stays editable while extra hours are asked for, so its stored status stays Draft/Reopened; the
  // request still says what waits: the Coordinator's decision, then the student's payment choice.
  if (base === "Draft" || base === "Reopened") {
    if (latest?.coordinatorDecision === "Pending") return "Pending Approval";
    if (latest?.settlementStatus === "Awaiting Payment Choice") return "Awaiting Payment Choice";
    return base;
  }

  if (base === "Ready for Student Review" || base === "Change Request Pending") {
    if (slotChanges.some((r) => r.status === "Pending")) return "Change Request Pending";
    if (base === "Change Request Pending") return "Ready for Student Review"; // request was answered or withdrawn
  }

  if (latest) {
    if (latest.coordinatorDecision === "Pending") return "Pending Approval";
    if (latest.settlementStatus === "Awaiting Payment Choice") return "Awaiting Payment Choice";
    if (latest.settlementStatus === "Deferred to Next Installment") return "Deferred to Next Installment";
    if (latest.settlementStatus === "Paid") return schedule.studentConfirmedAt ? "Ready to Process" : schedule.readyForReviewAt ? "Ready for Student Review" : base;
  }
  return base;
}

function groupBy(docs, key) {
  const map = new Map();
  for (const doc of docs) {
    const id = String(doc[key]);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(doc);
  }
  return map;
}

// options.academicTermId: compute for that term instead of the current one (404 if it doesn't exist).
async function computeForStudents(students, { academicTermId } = {}) {
  const result = new Map();
  if (students.length === 0) return result;

  let term;
  if (academicTermId) {
    term = await AcademicTerm.findById(academicTermId).lean();
    if (!term) throw Object.assign(new Error("Academic term not found"), { statusCode: 404 });
  } else {
    term = await getCurrentTerm();
  }
  const normalIds = students.filter((s) => s.role === "NormalStudent").map((s) => s._id);
  const advisingIds = students.filter((s) => s.role === "AdvisingStudent").map((s) => s._id);
  const termFilter = term ? { academicTerm: term._id } : { academicTerm: null };

  const [normalSchedules, swaps, advisingSchedules, slotChanges, extraHours] = await Promise.all([
    NormalStudentSchedule.find({ student: { $in: normalIds }, ...termFilter }).lean(),
    // A student's swap requests: the ones they sent and the one they completed for another student (req 37).
    SwapRequest.find({ $or: [{ requester: { $in: normalIds } }, { completedWith: { $in: normalIds } }], ...termFilter }).lean(),
    AdvisingStudentSchedule.find({ student: { $in: advisingIds }, ...termFilter }).lean(),
    SlotChangeRequest.find({ student: { $in: advisingIds } }).lean(),
    ExtraHoursRequest.find({ student: { $in: advisingIds } }).lean(),
  ]);

  const schedByStudent = groupBy([...normalSchedules, ...advisingSchedules], "student");
  const swapByStudent = groupBy(swaps, "requester");
  for (const swap of swaps) {
    if (!swap.completedWith) continue;
    const id = String(swap.completedWith);
    if (!swapByStudent.has(id)) swapByStudent.set(id, []);
    swapByStudent.get(id).push(swap);
  }
  const slotByStudent = groupBy(slotChanges, "student");
  const extraByStudent = groupBy(extraHours, "student");

  for (const student of students) {
    const id = String(student._id);
    const schedule = newest(schedByStudent.get(id) || []);
    let status;
    let related;
    if (student.role === "NormalStudent") {
      related = swapByStudent.get(id) || [];
      status = normalStatus(schedule, related);
    } else {
      related = [...(slotByStudent.get(id) || []), ...(extraByStudent.get(id) || [])];
      status = advisingStatus(schedule, slotByStudent.get(id) || [], extraByStudent.get(id) || []);
    }
    const blockingStep = (student.role === "NormalStudent" ? NORMAL_BLOCK : ADVISING_BLOCK)[status];
    const stamps = [student.updatedAt, schedule && schedule.updatedAt, ...related.map((r) => r.updatedAt)]
      .filter(Boolean)
      .map((d) => new Date(d).getTime());
    result.set(id, {
      status,
      blockingStep,
      // req 30 follow-up: the normal-student schedule's current group, so the directory can warn
      // who a group reassignment would move. Only meaningful for NormalStudent; schedule is
      // already fetched above for status, so this is free — no extra query.
      groupNumber: student.role === "NormalStudent" ? schedule?.groupNumber ?? null : null,
      lastUpdate: new Date(Math.max(...stamps)),
      academicTerm: term ? `${term.season} ${term.year}` : null,
    });
  }
  return result;
}

module.exports = {
  NORMAL_STATUSES,
  ADVISING_STATUSES,
  BLOCKING_STEPS,
  getCurrentTerm,
  computeForStudents,
};
