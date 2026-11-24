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
const User = require("../models/User");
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
// Optional query: ?status=Open|Completed|Withdrawn|Expired (default: all).
// Every term: the whole-schedule swap requests the logged-in Normal Student submitted (role "requester") and the ones
// they completed for another student (role "completer", req 37), with their group details and status. First, any of
// the student's Open requests whose swap deadline has passed is marked Expired, so the statuses are up to date.
// The other student is never named (as in req 36). Newest first: by submission, or for a request they completed, by
// when they completed it.
// Each request: the req 35 view (id, status, academicTerm { id, label }, groupNumberAtSubmission, courseCodeSet,
// desiredGroupNumbers, completedGroupNumber, submittedAt, updatedAt, completedAt) plus
//   role: "requester" | "completer",
//   myGroup: { before, after }: the student's group before the swap, and the group they moved into (null unless
//            Completed). The requester leaves groupNumberAtSubmission for completedGroupNumber; the completer the
//            other way round.
// 200 -> { requests, total, counts: { Open, Completed, Withdrawn, Expired } }   (counts ignore ?status)
// 400 -> unknown status.
const SWAP_STATUSES = ["Open", "Completed", "Withdrawn", "Expired"];

// A request as the student it concerns sees it (req 38, 39): the req 35 view plus their role and their own groups.
function myRequestView(request, term, me) {
  const role = String(request.requester) === String(me) ? "requester" : "completer";
  const view = SwapRequestService.requestView(request, term);
  const [before, after] = role === "requester"
    ? [view.groupNumberAtSubmission, view.completedGroupNumber]
    : [view.completedGroupNumber, view.groupNumberAtSubmission];
  return { ...view, role, myGroup: { before, after: request.status === "Completed" ? after : null } };
}

async function getMyRequests(req, res) {
  const { status } = req.query;
  if (status !== undefined && !SWAP_STATUSES.includes(status)) throw httpError(400, `status must be one of ${SWAP_STATUSES.join(", ")}`);

  await SwapRequestService.expireOverdue({ requester: req.user._id });

  const me = String(req.user._id);
  const all = await SwapRequest.find({ $or: [{ requester: req.user._id }, { completedWith: req.user._id }] }).lean();
  const terms = await AcademicTerm.find({ _id: { $in: [...new Set(all.map((r) => String(r.academicTerm)))] } }).lean();
  const termOf = new Map(terms.map((t) => [String(t._id), t]));

  const rows = all.map((request) => myRequestView(request, termOf.get(String(request.academicTerm)), me));
  const dateOf = (r) => new Date(r.role === "completer" ? r.completedAt : r.submittedAt).getTime() || 0;
  rows.sort((a, b) => dateOf(b) - dateOf(a) || String(b.id).localeCompare(String(a.id)));

  const counts = Object.fromEntries(SWAP_STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length]));
  const requests = status ? rows.filter((r) => r.status === status) : rows;
  res.json({ success: true, data: { requests, total: requests.length, counts }, error: null });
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
// No body. The logged-in Normal Student (the completer) takes another student's Open request and moves into the
// requester's current group; the requester moves into the completer's group.
// Inside ONE transaction, immediately before changing anything, it checks again: the request exists, is not the
// completer's own and is still Open; its term's swap deadline has not passed; both students have a schedule in that
// term (a Normal Student's assigned schedule is their processed record) and the requester's account is active; the
// completer's current group is one of the desired groups and differs from the requester's; both have exactly the
// same course codes, each course on the same offering. Then it exchanges the two schedules' group numbers and every
// lecture, tutorial and lab slot, course by course (so neither student's subjects change and no seat count changes:
// each slot keeps the same number of students), marks the request Completed and closes the completer's own Open
// request in that term (Withdrawn: it described the schedule they no longer have). Any failed check, or another
// completion or change getting there first, aborts the whole transaction: nothing is half-applied, and only the
// first valid completion succeeds. Both students are notified afterwards.
// 200 -> { request: the request (status Completed, completedGroupNumber = the requester's new group), myGroup (the
//          completer's new group), ownRequestWithdrawn: the id of the completer's own request closed, or null }
// 400 -> bad id. 404 -> no such request. 409 -> a check failed (the message says which); nothing changed.
async function completeSwap(req, res) {
  const { id } = req.params;
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) throw httpError(400, "Invalid swap request id");

  const session = await mongoose.startSession();
  let outcome;
  try {
    // withTransaction re-runs the whole check-and-exchange if another transaction touched the same documents, so
    // the second of two simultaneous completions sees the request already Completed and stops with a 409.
    await session.withTransaction(async () => {
      outcome = await completeInTransaction(req.user, id, session);
    });
  } finally {
    await session.endSession();
  }

  await NotificationService.notifySwapCompleted(outcome.requesterId, outcome.requesterNewGroup); // req 117
  await NotificationService.notifySwapCompleted(req.user._id, outcome.myGroup);
  if (outcome.ownRequestWithdrawn) await NotificationService.notifySwapWithdrawn(req.user._id);

  res.json({
    success: true,
    data: {
      request: SwapRequestService.requestView(outcome.request, outcome.term),
      myGroup: outcome.myGroup,
      ownRequestWithdrawn: outcome.ownRequestWithdrawn,
    },
    error: null,
  });
}

// The checks and the exchange of req 37, all reading and writing through `session`. Throws (409/404) to abort.
async function completeInTransaction(user, id, session) {
  const request = await SwapRequest.findById(id).session(session);
  if (!request) throw httpError(404, "Swap request not found");
  if (String(request.requester) === String(user._id)) throw httpError(409, "This is your own swap request; another student has to complete it.");
  if (request.status !== "Open") throw httpError(409, `This swap request is ${request.status}; only an Open request can be completed.`);

  const term = await AcademicTerm.findById(request.academicTerm).session(session).lean();
  if (!term) throw httpError(409, "This swap request's term no longer exists.");
  const label = SwapRequestService.termLabel(term);
  const deadline = SwapRequestService.swapDeadline(term);
  if (!deadline.set) throw httpError(409, `${label} has no swap deadline set, so swaps are not open.`);
  if (deadline.passed) throw httpError(409, `The swap deadline for ${label} (${deadline.day}) has passed.`);

  // One after another: a transaction's operations must not run in parallel on the same session.
  const mine = await NormalStudentSchedule.findOne({ student: user._id, academicTerm: term._id }).populate("courses.course", "courseCode").session(session).lean();
  const theirs = await NormalStudentSchedule.findOne({ student: request.requester, academicTerm: term._id }).populate("courses.course", "courseCode").session(session).lean();
  const requester = await User.findById(request.requester).select("role isActive").session(session).lean();
  if (!mine) throw httpError(409, `You have no schedule in ${label}, so you cannot take part in a swap there.`);
  if (!theirs) throw httpError(409, `The requester no longer has a schedule in ${label}.`);
  if (!requester || requester.role !== "NormalStudent" || requester.isActive === false) throw httpError(409, "The requester's account is no longer active.");
  if (!(request.desiredGroupNumbers || []).includes(mine.groupNumber)) {
    throw httpError(409, `Your group ${mine.groupNumber} is not one the requester asked for (${(request.desiredGroupNumbers || []).join(", ")}).`);
  }
  if (mine.groupNumber === theirs.groupNumber) throw httpError(409, `You are both in group ${mine.groupNumber} already; there is nothing to swap.`);
  if (!SwapRequestService.sameCodes(SwapRequestService.courseCodeSet(mine), SwapRequestService.courseCodeSet(theirs))) {
    throw httpError(409, "Your registered subjects are no longer exactly the requester's, so the schedules cannot be swapped.");
  }

  // Course by course: the same course on the same offering in both schedules; each takes the other's slots.
  const theirsByCourse = new Map(theirs.courses.map((c) => [String(c.course?._id ?? c.course), c]));
  if (theirsByCourse.size !== mine.courses.length) throw httpError(409, "The two schedules do not hold the same courses.");
  const slotsOf = (entry) => (entry.slots || []).map((s) => ({ slotId: s.slotId, type: s.type }));
  const myNew = [];
  const theirNew = [];
  for (const entry of mine.courses) {
    const courseId = String(entry.course?._id ?? entry.course);
    const other = theirsByCourse.get(courseId);
    if (!other || String(other.offering) !== String(entry.offering)) {
      throw httpError(409, `${entry.course?.courseCode || "A course"} is not on the same offering in both schedules, so its slots cannot be exchanged.`);
    }
    myNew.push({ course: courseId, offering: entry.offering, slots: slotsOf(other) });
    theirNew.push({ course: courseId, offering: other.offering, slots: slotsOf(entry) });
  }

  // The exchange. Each write only applies to the schedule exactly as it was read; together with the request's
  // Open -> Completed write they commit or abort as one.
  const applied = [];
  applied.push(await NormalStudentSchedule.updateOne(
    { _id: mine._id, groupNumber: mine.groupNumber, updatedAt: mine.updatedAt },
    { $set: { groupNumber: theirs.groupNumber, courses: myNew, status: "Swap Completed" } },
    { session }
  ));
  applied.push(await NormalStudentSchedule.updateOne(
    { _id: theirs._id, groupNumber: theirs.groupNumber, updatedAt: theirs.updatedAt },
    { $set: { groupNumber: mine.groupNumber, courses: theirNew, status: "Swap Completed" } },
    { session }
  ));
  if (applied.some((r) => r.modifiedCount !== 1)) throw httpError(409, "One of the schedules changed meanwhile; reload and try again.");

  // The completer's own Open request described the schedule they no longer have. Closed first, so the completed
  // swap is the newest change in their status (WorkflowStatusService).
  const own = await SwapRequest.findOneAndUpdate(
    { requester: user._id, academicTerm: term._id, status: "Open" },
    { $set: { status: "Withdrawn" } },
    { session, returnDocument: "after" }
  );
  const completed = await SwapRequest.findOneAndUpdate(
    { _id: request._id, status: "Open" },
    { $set: { status: "Completed", completedWith: user._id, completedGroupNumber: mine.groupNumber, completedAt: new Date() } },
    { session, returnDocument: "after" }
  );
  if (!completed) throw httpError(409, "This swap request was just completed or withdrawn.");

  return {
    request: completed,
    term,
    requesterId: request.requester,
    requesterNewGroup: mine.groupNumber,
    myGroup: theirs.groupNumber,
    ownRequestWithdrawn: own ? own._id : null,
  };
}

// DELETE /api/swapRequests/:id — req 39 — Withdraw my own open request.
// No body. The logged-in Normal Student withdraws a whole-schedule swap request they submitted, while it is Open.
// A Completed, Withdrawn or Expired request cannot be withdrawn. An Open request whose swap deadline has passed is
// marked Expired first (as req 38 does), so it is refused as expired. The change is one conditional write
// (Open -> Withdrawn), so a completion (req 37) or a second withdrawal at the same moment cannot both succeed: whichever
// is first wins and the other gets 409. Nothing else about the student's schedule changes (no group or slot moves);
// the schedule shows "Swap Withdrawn", the request stops being offered to other students (req 36) and the student
// may submit a new one (req 35). The student is notified (req 117).
// 200 -> the request as GET /mine shows it (status "Withdrawn", role "requester", myGroup, updatedAt).
// 400 -> bad id. 404 -> no such request, or it is not the student's own (another student's request is not revealed).
// 409 -> it is Completed, already Withdrawn or Expired (the message says which); nothing changed.
const CANNOT_WITHDRAW = {
  Completed: "This swap request is already completed, so it cannot be withdrawn.",
  Withdrawn: "This swap request is already withdrawn.",
  Expired: "This swap request has expired, so it cannot be withdrawn.",
};
async function withdrawSwapRequest(req, res) {
  const { id } = req.params;
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) throw httpError(400, "Invalid swap request id");

  await SwapRequestService.expireOverdue({ requester: req.user._id });

  const withdrawn = await SwapRequest.findOneAndUpdate(
    { _id: id, requester: req.user._id, status: "Open" },
    { $set: { status: "Withdrawn" } },
    { returnDocument: "after" }
  ).lean();
  if (!withdrawn) {
    const existing = await SwapRequest.findOne({ _id: id, requester: req.user._id }).select("status").lean();
    if (!existing) throw httpError(404, "Swap request not found");
    throw httpError(409, CANNOT_WITHDRAW[existing.status] || `This swap request is ${existing.status}; only an Open request can be withdrawn.`);
  }

  await NormalStudentSchedule.updateOne(
    { student: req.user._id, academicTerm: withdrawn.academicTerm, status: "Swap Request Open" },
    { $set: { status: "Swap Withdrawn" } }
  );
  await NotificationService.notifySwapWithdrawn(req.user._id); // req 117

  const term = await AcademicTerm.findById(withdrawn.academicTerm).lean();
  res.json({ success: true, data: myRequestView(withdrawn, term, req.user._id), error: null });
}

module.exports = {
  getSwapForm,
  createSwapRequest,
  getMyRequests,
  getOpenEligibleRequests,
  completeSwap,
  withdrawSwapRequest,
};
