/**
 * services/PendingWorkService.js
 *
 * The Coordinator's pending-work dashboard (req 122): every student's
 * workflow status, blocking step and the requests still waiting for someone,
 * grouped by student type, by request type and by Advisor.
 *
 * Nothing here is stored or typed in by hand. Status and blocking step come
 * from WorkflowStatusService (computed from completed actions, so an Advisor
 * can never overwrite them, req 6 / 122). "Requests awaiting action" are read
 * live from the request collections:
 *
 *   Swap Request            Open (normal students, current term)  → waits on a swap partner
 *   Slot Change             Pending                               → waits on the Advisor
 *   Extra Hours             coordinatorDecision Pending           → waits on the Coordinator
 *   Extra Hours Payment     settlementStatus Awaiting Payment Choice → waits on the student
 *   Mandatory Course Removal Pending                              → waits on the Coordinator
 *   Exit Exam               Pending                               → waits on the Coordinator
 *   Graduation Plan         Submitted                             → waits on the Coordinator
 *
 * Group swaps of normal students (current term) are also counted by status
 * in groups.swaps: open ones wait on a partner, completed ones are done, as
 * req 122 asks for both.
 *
 * Main entry point: buildDashboard() → { academicTerm, students, groups }.
 */

const User = require("../models/User");
const Course = require("../models/Course");
const SwapRequest = require("../models/SwapRequest");
const SlotChangeRequest = require("../models/SlotChangeRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const ExitExamRequest = require("../models/ExitExamRequest");
const GraduationPlan = require("../models/GraduationPlan");
const WorkflowStatusService = require("./WorkflowStatusService");

const STUDENT_TYPE = { NormalStudent: "Normal", AdvisingStudent: "Advising" };

// One entry per request type, in the order the dashboard lists them.
const REQUEST_TYPES = [
  { type: "Swap Request", waitingOn: "Swap partner", studentType: "Normal" },
  { type: "Slot Change", waitingOn: "Advisor", studentType: "Advising" },
  { type: "Extra Hours", waitingOn: "Coordinator", studentType: "Advising" },
  { type: "Extra Hours Payment", waitingOn: "Student", studentType: "Advising" },
  { type: "Mandatory Course Removal", waitingOn: "Coordinator", studentType: "Advising" },
  { type: "Exit Exam", waitingOn: "Coordinator", studentType: "Advising" },
  { type: "Graduation Plan", waitingOn: "Coordinator", studentType: "Advising" },
];
const WAITING_ON = Object.fromEntries(REQUEST_TYPES.map((r) => [r.type, r.waitingOn]));

const codeOf = (course) => course?.courseCode || null;

async function openRequests(term) {
  const withCourse = { path: "course", model: Course, select: "courseCode" };
  const [swaps, slotChanges, extraHours, removals, exitExams, plans] = await Promise.all([
    SwapRequest.find({ status: "Open", ...(term ? { academicTerm: term._id } : {}) })
      .select("requester createdAt groupNumberAtSubmission desiredGroupNumbers")
      .lean(),
    SlotChangeRequest.find({ status: "Pending" }).select("student course currentSlot createdAt").populate(withCourse).lean(),
    ExtraHoursRequest.find({
      $or: [{ coordinatorDecision: "Pending" }, { coordinatorDecision: "Approved", settlementStatus: "Awaiting Payment Choice" }],
    })
      .select("student coordinatorDecision settlementStatus courses totalCost createdAt respondedAt")
      .populate({ path: "courses.course", model: Course, select: "courseCode" })
      .lean(),
    MandatoryCourseRemovalRequest.find({ status: "Pending" }).select("student course createdAt").populate(withCourse).lean(),
    ExitExamRequest.find({ status: "Pending" }).select("student course createdAt").populate(withCourse).lean(),
    GraduationPlan.find({ status: "Submitted" }).select("student submittedAt createdAt").lean(),
  ]);

  const items = [];
  for (const r of swaps) {
    const wanted = (r.desiredGroupNumbers || []).join(", ");
    items.push({ student: r.requester, type: "Swap Request", id: r._id, since: r.createdAt,
      detail: `From group ${r.groupNumberAtSubmission ?? "?"}${wanted ? ` to group ${wanted}` : ""}` });
  }
  for (const r of slotChanges) {
    items.push({ student: r.student, type: "Slot Change", id: r._id, since: r.createdAt,
      detail: [codeOf(r.course), r.currentSlot?.type].filter(Boolean).join(" ") });
  }
  for (const r of extraHours) {
    const codes = (r.courses || []).map((c) => codeOf(c.course)).filter(Boolean).join(", ");
    if (r.coordinatorDecision === "Pending") {
      items.push({ student: r.student, type: "Extra Hours", id: r._id, since: r.createdAt, detail: codes });
    } else {
      items.push({ student: r.student, type: "Extra Hours Payment", id: r._id, since: r.respondedAt || r.createdAt,
        detail: [codes, r.totalCost ? `EGP ${r.totalCost.toLocaleString("en-US")}` : null].filter(Boolean).join(" · ") });
    }
  }
  for (const r of removals) {
    items.push({ student: r.student, type: "Mandatory Course Removal", id: r._id, since: r.createdAt, detail: codeOf(r.course) || "" });
  }
  for (const r of exitExams) {
    items.push({ student: r.student, type: "Exit Exam", id: r._id, since: r.createdAt, detail: codeOf(r.course) || "" });
  }
  for (const p of plans) {
    items.push({ student: p.student, type: "Graduation Plan", id: p._id, since: p.submittedAt || p.createdAt, detail: "Submitted for review" });
  }
  return items;
}

function countBy(list, key) {
  const counts = new Map();
  for (const item of list) counts.set(key(item), (counts.get(key(item)) || 0) + 1);
  return counts;
}

async function buildDashboard() {
  const term = await WorkflowStatusService.getCurrentTerm();
  const students = await User.find({ role: { $in: ["NormalStudent", "AdvisingStudent"] } })
    .select("fullName gucEmail studentId role major currentSemester isActive assignedAdvisor updatedAt")
    .populate({ path: "assignedAdvisor", model: User, select: "fullName gucEmail" })
    .sort({ fullName: 1 })
    .lean();

  const [workflow, requests, swapCounts] = await Promise.all([
    WorkflowStatusService.computeForStudents(students, term ? { academicTermId: term._id } : {}),
    openRequests(term),
    SwapRequest.aggregate([
      { $match: term ? { academicTerm: term._id } : { _id: null } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);
  const swapsByStatus = Object.fromEntries(swapCounts.map((row) => [row._id, row.count]));

  const byStudent = new Map();
  for (const request of requests) {
    const id = String(request.student);
    if (!byStudent.has(id)) byStudent.set(id, []);
    byStudent.get(id).push({
      id: request.id,
      type: request.type,
      waitingOn: WAITING_ON[request.type],
      since: request.since,
      detail: request.detail,
    });
  }

  const rows = students.map((student) => {
    const flow = workflow.get(String(student._id));
    const pending = (byStudent.get(String(student._id)) || []).sort((a, b) => new Date(a.since) - new Date(b.since));
    const advisor = student.assignedAdvisor;
    return {
      id: student._id,
      fullName: student.fullName,
      gucEmail: student.gucEmail,
      studentId: student.studentId || null,
      studentType: STUDENT_TYPE[student.role],
      major: student.major || null,
      currentSemester: student.currentSemester ?? null,
      isActive: student.isActive !== false,
      assignedAdvisor: advisor && advisor.fullName ? { id: advisor._id, fullName: advisor.fullName, gucEmail: advisor.gucEmail } : null,
      workflowStatus: flow.status,
      blockingStep: flow.blockingStep,
      isBlocked: flow.blockingStep !== "None",
      lastUpdate: flow.lastUpdate,
      pendingRequests: pending,
    };
  });

  // Requests that belong to students who no longer exist are skipped: there is no one to act for.
  const known = new Set(rows.map((row) => String(row.id)));
  const liveRequests = requests.filter((request) => known.has(String(request.student)));

  const byStudentType = ["Normal", "Advising"].map((studentType) => {
    const group = rows.filter((row) => row.studentType === studentType);
    const statuses = studentType === "Normal" ? WorkflowStatusService.NORMAL_STATUSES : WorkflowStatusService.ADVISING_STATUSES;
    const statusCounts = countBy(group, (row) => row.workflowStatus);
    return {
      studentType,
      students: group.length,
      blocked: group.filter((row) => row.isBlocked).length,
      pendingRequests: group.reduce((sum, row) => sum + row.pendingRequests.length, 0),
      byStatus: statuses.map((status) => ({ status, count: statusCounts.get(status) || 0 })),
    };
  });

  const byRequestType = REQUEST_TYPES.map(({ type, waitingOn, studentType }) => {
    const group = liveRequests.filter((request) => request.type === type);
    const oldest = group.reduce((min, r) => (!min || new Date(r.since) < new Date(min) ? r.since : min), null);
    return { type, waitingOn, studentType, count: group.length, oldestSince: oldest };
  });

  const advisorGroups = new Map();
  for (const row of rows.filter((r) => r.studentType === "Advising")) {
    const key = row.assignedAdvisor ? String(row.assignedAdvisor.id) : "none";
    if (!advisorGroups.has(key)) advisorGroups.set(key, { advisor: row.assignedAdvisor, rows: [] });
    advisorGroups.get(key).rows.push(row);
  }
  const byAdvisor = [...advisorGroups.values()]
    .map(({ advisor, rows: group }) => ({
      advisor,
      students: group.length,
      blocked: group.filter((row) => row.isBlocked).length,
      waitingOnAdvisor: group.filter((row) => row.blockingStep.startsWith("Advisor")).length,
      pendingRequests: group.reduce((sum, row) => sum + row.pendingRequests.length, 0),
    }))
    .sort((a, b) => (a.advisor ? a.advisor.fullName : "￿").localeCompare(b.advisor ? b.advisor.fullName : "￿"));

  // Every group swap of the term by status (req 122: open and completed swaps).
  const swaps = ["Open", "Completed", "Withdrawn", "Expired"].map((status) => ({ status, count: swapsByStatus[status] || 0 }));

  return {
    academicTerm: term ? { id: term._id, label: `${term.season} ${term.year}` } : null,
    generatedAt: new Date(),
    students: rows,
    groups: { byStudentType, byRequestType, byAdvisor, swaps },
    requestTypes: REQUEST_TYPES,
    statuses: { Normal: WorkflowStatusService.NORMAL_STATUSES, Advising: WorkflowStatusService.ADVISING_STATUSES },
  };
}

module.exports = { REQUEST_TYPES, buildDashboard };
