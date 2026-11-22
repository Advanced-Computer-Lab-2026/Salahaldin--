/**
 * controllers/SwapRequestsController.js
 *
 * Request handlers for the `swapRequests` resource: Normal Student
 * whole-schedule swaps (req 35-39). Each handler is wired to its method,
 * path and role guard in routes/SwapRequestsRoutes.js, mounted at
 * /api/swapRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const SwapRequest = require("../models/SwapRequest");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AcademicTerm = require("../models/AcademicTerm");
const WorkflowStatusService = require("../services/WorkflowStatusService");
const ScheduleViewService = require("../services/ScheduleViewService");
const NotificationService = require("../services/NotificationService");
const SwapRequestService = require("../services/SwapRequestService");

// Handlers throw; ErrorHandlerMiddleware.js turns err.statusCode into the HTTP response.
function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// req 35: the system fills these in from the student's schedule; a request that tries to set them is refused.
const SYSTEM_FIELDS = ["groupNumber", "groupNumberAtSubmission", "currentGroup", "courseCodeSet", "courses", "currentSchedule", "schedule", "status", "requester"];

// The term asked for, or the current one (as the schedule view does, req 31). 400 bad id, 404 no such term.
async function readTerm(academicTermId) {
  if (academicTermId !== undefined && (typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId))) {
    throw httpError(400, "academicTermId must be an academic term id");
  }
  const term = academicTermId ? await AcademicTerm.findById(academicTermId).lean() : await WorkflowStatusService.getCurrentTerm();
  if (!term) throw httpError(404, "Academic term not found");
  return term;
}

// Everything the swap form needs for one student and term (req 35): the schedule from the processed record (with
// courses populated for the course-code set), its full weekly view, the eligible groups and any active request.
// 404 when the student has no schedule in that term.
async function swapContext(user, term) {
  const schedule = await NormalStudentSchedule.findOne({ student: user._id, academicTerm: term._id })
    .populate("courses.course", "courseCode")
    .lean();
  const label = SwapRequestService.termLabel(term);
  if (!schedule) throw httpError(404, `You have no schedule in ${label} yet, so there is nothing to swap.`);
  const [currentSchedule, eligible, active] = await Promise.all([
    ScheduleViewService.getWeeklySchedule({ viewer: user, studentId: String(user._id), academicTermId: String(term._id), kind: "normal" }),
    SwapRequestService.eligibleTemplates({ termId: term._id, schedule }),
    SwapRequest.findOne({ requester: user._id, academicTerm: term._id, status: "Open" }).lean(),
  ]);
  return { schedule, currentSchedule, eligibleGroups: eligible.map((t) => t.groupNumber), active, label };
}

// GET /api/swapRequests/form — req 35 — What the swap form shows before the student submits.
// Optional query: ?academicTermId=<id> (default: the current term).
// The student's current group and complete current schedule come from their schedule (read-only, as req 31 shows
// it), with the groups they may ask for (req 34's rule), the swap deadline, and their active request if they have one.
// 200 -> { academicTerm: { id, label }, deadline: { date: "YYYY-MM-DD" | null, passed }, currentGroup,
//          currentSchedule, eligibleGroups: [groupNumber], activeRequest: request | null,
//          canSubmit, reason: why not (null when canSubmit) }
// 400 -> bad academicTermId. 404 -> no such term, or no schedule in it.
async function getSwapForm(req, res) {
  const term = await readTerm(req.query.academicTermId);
  const { schedule, currentSchedule, eligibleGroups, active, label } = await swapContext(req.user, term);
  const deadline = SwapRequestService.swapDeadline(term);

  let reason = null;
  if (!deadline.set) reason = `${label} has no swap deadline set, so swap requests are not open.`;
  else if (deadline.passed) reason = `The swap deadline for ${label} (${deadline.day}) has passed.`;
  else if (active) reason = "You already have an active swap request. Withdraw it before submitting another.";
  else if (eligibleGroups.length === 0) reason = "No other group has exactly your courses, so there is no group to swap with.";

  res.json({
    success: true,
    data: {
      academicTerm: { id: term._id, label },
      deadline: { date: deadline.day, passed: deadline.passed },
      currentGroup: schedule.groupNumber ?? null,
      currentSchedule,
      eligibleGroups,
      activeRequest: active ? SwapRequestService.requestView(active, term) : null,
      canSubmit: reason === null,
      reason,
    },
    error: null,
  });
}

// POST /api/swapRequests — req 35 — Snapshot current group + course set; store desired group numbers.
// A Normal Student asks to swap their whole schedule with a student of another group.
// Body: { desiredGroupNumbers: [groupNumber, ...] (one or more), academicTermId? (default: the current term) }
// The student never sends their own group or schedule: the system takes them from the student's schedule (the
// processed record) and stores a snapshot (groupNumberAtSubmission, courseCodeSet). Sending them is refused.
// Rules, in order: the term's swap deadline has not passed (the deadline day itself still counts); the student has a
// schedule in that term; they have no other active (Open) request in it; every desired group is one of their
// eligible groups (req 34: same term, exactly the same courses, not their own group; any major).
// After saving, the schedule shows "Swap Request Open" and the students of the desired groups who could complete
// the swap are notified (req 117). Nothing else changes until another student completes it (req 37).
// 201 -> the request plus currentSchedule (the student's full schedule, as req 31 shows it).
// 400 -> bad body (missing, empty, repeated or non-whole-number groups; a system field sent; a group that is not
//        eligible, e.g. the student's own). 404 -> no such term, or no schedule in it.
// 409 -> the deadline has passed or is not set, an active request already exists, or no group is eligible.
async function createSwapRequest(req, res) {
  const body = req.body || {};
  const fixed = SYSTEM_FIELDS.filter((key) => body[key] !== undefined);
  if (fixed.length) {
    throw httpError(400, `${fixed.join(", ")} ${fixed.length === 1 ? "is" : "are"} filled in by the system from your current schedule and cannot be changed.`);
  }
  const desired = body.desiredGroupNumbers;
  if (!Array.isArray(desired) || desired.length === 0) throw httpError(400, "desiredGroupNumbers must list at least one group number.");
  if (!desired.every((g) => Number.isInteger(g) && g >= 1)) throw httpError(400, "Every desired group must be a whole number from 1.");
  if (new Set(desired).size !== desired.length) throw httpError(400, "A desired group is listed more than once.");

  const term = await readTerm(body.academicTermId);
  const deadline = SwapRequestService.swapDeadline(term);
  const label = SwapRequestService.termLabel(term);
  if (!deadline.set) throw httpError(409, `${label} has no swap deadline set, so swap requests are not open.`);
  if (deadline.passed) throw httpError(409, `The swap deadline for ${label} (${deadline.day}) has passed.`);

  const { schedule, currentSchedule, eligibleGroups, active } = await swapContext(req.user, term);
  if (active) throw httpError(409, "You already have an active swap request. Withdraw it before submitting another.");
  if (eligibleGroups.length === 0) throw httpError(409, "No other group has exactly your courses, so there is no group to swap with.");
  const own = desired.filter((g) => g === schedule.groupNumber);
  if (own.length) throw httpError(400, `Group ${own[0]} is your own group.`);
  const notEligible = desired.filter((g) => !eligibleGroups.includes(g));
  if (notEligible.length) {
    throw httpError(400, `You cannot swap into group ${notEligible.join(", ")}: it does not have exactly your courses. Eligible groups: ${eligibleGroups.join(", ")}.`);
  }

  const courseCodeSet = SwapRequestService.courseCodeSet(schedule);
  const desiredGroupNumbers = [...desired].sort((a, b) => a - b);
  let request;
  try {
    await SwapRequest.init(); // makes sure the one-open-request index exists before relying on it
    request = await SwapRequest.create({
      requester: req.user._id,
      academicTerm: term._id,
      groupNumberAtSubmission: schedule.groupNumber,
      courseCodeSet,
      desiredGroupNumbers,
      status: "Open",
    });
  } catch (error) {
    // Two submissions at the same moment: the index lets only one be saved.
    if (error?.code === 11000) throw httpError(409, "You already have an active swap request. Withdraw it before submitting another.");
    throw error;
  }

  await NormalStudentSchedule.updateOne({ _id: schedule._id }, { $set: { status: "Swap Request Open" } });
  const students = await SwapRequestService.matchingStudents({ termId: term._id, groupNumbers: desiredGroupNumbers, courseCodes: courseCodeSet, excludeStudentId: req.user._id });
  await NotificationService.notifyMany(students, NotificationService.TYPES.SWAP_REQUEST_AVAILABLE, "A whole-schedule swap request matching your group is open."); // req 117

  res.status(201).json({ success: true, data: { ...SwapRequestService.requestView(request, term), currentSchedule }, error: null });
}

// GET /api/swapRequests/mine — req 38 — My submitted/completed requests.
async function getMyRequests(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/swapRequests/open — req 36 — Open requests I'm eligible to complete (identity hidden).
// Optional query: ?academicTermId=<id> (default: the current term).
// The Open whole-schedule swap requests of other students that the logged-in Normal Student could complete (req 37).
// A request is listed only when all of these hold:
//   - it is Open, in that term, and not the viewer's own;
//   - the viewer's current group is one of its desired groups;
//   - both students have a schedule in that term (a Normal Student's assigned schedule is their processed, final
//     record) and both have exactly the same course codes (read from the schedules now, not from the snapshot);
//   - the requester's account is active, and the term's swap deadline has not passed (after it nothing can be
//     completed, so nothing is listed).
// The requester stays anonymous: each request shows its id (to complete it, req 37), when it was submitted, the
// requester's current group, their complete schedule (as req 31 shows it, without who it is) and all their desired
// groups. Oldest first.
// 200 -> { academicTerm, deadline: { date, passed }, myGroup, requests: [{ id, submittedAt, requesterGroup,
//          desiredGroupNumbers, schedule }], total, reason }   (reason: why the list is empty because of the deadline, else null)
// 400 -> bad academicTermId. 404 -> no such term, or the viewer has no schedule in it.
async function getOpenEligibleRequests(req, res) {
  const term = await readTerm(req.query.academicTermId);
  const label = SwapRequestService.termLabel(term);
  const mine = await NormalStudentSchedule.findOne({ student: req.user._id, academicTerm: term._id })
    .populate("courses.course", "courseCode")
    .lean();
  if (!mine) throw httpError(404, `You have no schedule in ${label} yet, so there is no swap you could complete.`);
  const myCodes = SwapRequestService.courseCodeSet(mine);
  const deadline = SwapRequestService.swapDeadline(term);

  let reason = null;
  if (!deadline.set) reason = `${label} has no swap deadline set, so swaps are not open.`;
  else if (deadline.passed) reason = `The swap deadline for ${label} (${deadline.day}) has passed.`;

  const requests = [];
  if (!reason) {
    const open = await SwapRequest.find({
      academicTerm: term._id,
      status: "Open",
      requester: { $ne: req.user._id },
      desiredGroupNumbers: mine.groupNumber,
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    const schedules = await NormalStudentSchedule.find({ academicTerm: term._id, student: { $in: open.map((r) => r.requester) } })
      .populate("courses.course", "courseCode")
      .populate("student", "role isActive")
      .lean();
    const scheduleOf = new Map(schedules.map((s) => [String(s.student?._id), s]));

    for (const request of open) {
      const theirs = scheduleOf.get(String(request.requester));
      if (!theirs || theirs.student?.role !== "NormalStudent" || theirs.student.isActive === false) continue;
      if (theirs.groupNumber === mine.groupNumber) continue; // already in the viewer's group: nothing to swap
      if (!SwapRequestService.sameCodes(SwapRequestService.courseCodeSet(theirs), myCodes)) continue;
      let schedule;
      try {
        schedule = await ScheduleViewService.anonymousNormalView(theirs._id);
      } catch {
        schedule = null; // a schedule pointing at a missing slot can't be shown, so it can't be swapped into either
      }
      if (!schedule) continue;
      requests.push({
        id: request._id,
        submittedAt: request.createdAt,
        requesterGroup: theirs.groupNumber,
        desiredGroupNumbers: request.desiredGroupNumbers || [],
        schedule,
      });
    }
  }

  res.json({
    success: true,
    data: {
      academicTerm: { id: term._id, label },
      deadline: { date: deadline.day, passed: deadline.passed },
      myGroup: mine.groupNumber ?? null,
      requests,
      total: requests.length,
      reason,
    },
    error: null,
  });
}

// POST /api/swapRequests/:id/complete — req 37 — Revalidate everything, then atomically exchange both students' groups/slots.
async function completeSwap(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/swapRequests/:id — req 39 — Withdraw my own open request.
async function withdrawSwapRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getSwapForm,
  createSwapRequest,
  getMyRequests,
  getOpenEligibleRequests,
  completeSwap,
  withdrawSwapRequest,
};
