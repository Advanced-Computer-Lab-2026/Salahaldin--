/**
 * services/SwapRequestService.js
 *
 * Shared rules for Normal Student whole-schedule swaps (req 34-39):
 *  - which other groups a student may swap with (req 34 lists them, req 35 checks a request against them);
 *  - the swap deadline;
 *  - a swap request as the API returns it;
 *  - expiring Open requests once their term's swap deadline has passed (req 38).
 * Apart from expiring, the controllers create and change requests.
 */

const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const SwapRequest = require("../models/SwapRequest");
const AcademicTerm = require("../models/AcademicTerm");
const NotificationService = require("./NotificationService");

// The sorted, distinct course codes of a schedule or template whose courses[].course is populated.
const courseCodeSet = (doc) => [...new Set((doc.courses || []).map((c) => c.course?.courseCode).filter(Boolean))].sort();
const sameCodes = (a, b) => a.join("|") === b.join("|");

/**
 * The standard schedule groups (templates, req 28) a student may swap into, sorted by group number: the same term,
 * exactly the same course codes as the student's schedule (no extra and no missing subject), and not the student's
 * own group (req 34-37). The major does not matter: in semesters 1-4 CS and DMET take the same courses, so their
 * groups can swap; from semester 5 their courses differ, so the course codes keep them apart.
 * `schedule` must have courses[].course populated with courseCode.
 */
async function eligibleTemplates({ termId, schedule }) {
  const codes = courseCodeSet(schedule);
  const templates = await StandardScheduleTemplate.find({ academicTerm: termId })
    .populate("courses.course", "courseCode")
    .lean();
  return templates
    .filter((t) => t.groupNumber !== schedule.groupNumber && sameCodes(courseCodeSet(t), codes))
    .sort((a, b) => a.groupNumber - b.groupNumber);
}

/**
 * The students a new swap request concerns (req 117, "a swap request matching your group is open"): active Normal
 * Students of the same term whose schedule is in one of the desired groups and has exactly the same course codes,
 * i.e. the students who could complete it (req 36-37).
 */
async function matchingStudents({ termId, groupNumbers, courseCodes, excludeStudentId }) {
  const schedules = await NormalStudentSchedule.find({ academicTerm: termId, groupNumber: { $in: groupNumbers } })
    .populate("student", "role isActive")
    .populate("courses.course", "courseCode")
    .lean();
  return schedules
    .filter((s) => s.student && s.student.role === "NormalStudent" && s.student.isActive !== false)
    .filter((s) => String(s.student._id) !== String(excludeStudentId))
    .filter((s) => sameCodes(courseCodeSet(s), courseCodes))
    .map((s) => s.student._id);
}

// The swap deadline as a Cairo calendar day ("YYYY-MM-DD"), or null. The deadline day itself still counts.
const cairoDay = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(date);
function swapDeadline(term) {
  const time = term.normalSwapDeadline ? new Date(term.normalSwapDeadline).getTime() : NaN;
  if (!Number.isFinite(time)) return { day: null, passed: false, set: false };
  const day = cairoDay(new Date(time));
  return { day, passed: cairoDay(new Date()) > day, set: true };
}

const termLabel = (term) => (term ? `${term.season} ${term.year}` : null);

// A swap request as the API returns it (req 35, and later 36-39). Never who submitted or completed it.
// completedAt: when the swap happened (req 37 stores it; an older Completed request falls back to its last change).
function requestView(request, term) {
  return {
    id: request._id,
    status: request.status,
    academicTerm: term ? { id: term._id, label: termLabel(term) } : null,
    groupNumberAtSubmission: request.groupNumberAtSubmission ?? null,
    courseCodeSet: request.courseCodeSet || [],
    desiredGroupNumbers: request.desiredGroupNumbers || [],
    completedGroupNumber: request.completedGroupNumber ?? null,
    submittedAt: request.createdAt,
    updatedAt: request.updatedAt,
    completedAt: request.status === "Completed" ? (request.completedAt ?? request.updatedAt ?? null) : null,
  };
}

/**
 * req 38 (status Expired) and req 117 (SwapExpired): an Open request whose term's swap deadline has passed can no
 * longer be completed (req 37 refuses it, req 36 stops listing it), so it becomes Expired. The requester's schedule
 * shows "Swap Expired" (if it still showed "Swap Request Open") and the requester is notified once.
 * `requester` limits it to one student (GET /mine runs it first, so the list is never out of date); without it, it
 * covers everyone (ScheduledJobsService runs it every hour). Safe to run again: only a request still Open changes,
 * so a request completed or withdrawn at the same moment is left alone. A term without a deadline never expires.
 * Returns the requests it expired.
 */
async function expireOverdue({ requester } = {}) {
  const open = await SwapRequest.find({ status: "Open", ...(requester ? { requester } : {}) })
    .select("requester academicTerm")
    .lean();
  if (open.length === 0) return [];
  const termIds = [...new Set(open.map((r) => String(r.academicTerm)))];
  const terms = await AcademicTerm.find({ _id: { $in: termIds } }).select("normalSwapDeadline").lean();
  const overdue = new Set(terms.filter((t) => swapDeadline(t).passed).map((t) => String(t._id)));

  const expired = [];
  for (const request of open.filter((r) => overdue.has(String(r.academicTerm)))) {
    const done = await SwapRequest.findOneAndUpdate({ _id: request._id, status: "Open" }, { $set: { status: "Expired" } }, { returnDocument: "after" });
    if (!done) continue; // completed or withdrawn meanwhile
    await NormalStudentSchedule.updateOne(
      { student: request.requester, academicTerm: request.academicTerm, status: "Swap Request Open" },
      { $set: { status: "Swap Expired" } }
    );
    await NotificationService.notifySwapExpired(request.requester);
    expired.push(done);
  }
  return expired;
}

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

/**
 * Everything a swap request is checked against for one Normal Student and term (req 35): their schedule (courses
 * populated, for the course-code set), its full weekly view, the eligible groups and their active (Open) request.
 * 404 when the student has no schedule in that term.
 */
async function context(user, term) {
  const ScheduleViewService = require("./ScheduleViewService");
  const schedule = await NormalStudentSchedule.findOne({ student: user._id, academicTerm: term._id })
    .populate("courses.course", "courseCode")
    .lean();
  const label = termLabel(term);
  if (!schedule) throw httpError(404, `You have no schedule in ${label} yet, so there is nothing to swap.`);
  const [currentSchedule, eligible, active] = await Promise.all([
    ScheduleViewService.getWeeklySchedule({ viewer: user, studentId: String(user._id), academicTermId: String(term._id), kind: "normal" }),
    eligibleTemplates({ termId: term._id, schedule }),
    SwapRequest.findOne({ requester: user._id, academicTerm: term._id, status: "Open" }).lean(),
  ]);
  return { schedule, currentSchedule, eligibleGroups: eligible.map((t) => t.groupNumber), active, label };
}

/**
 * Why `user` may not ask to swap into `desired` (group numbers) in `term` right now, as { statusCode, message }, or
 * null when they may. The rules of req 35, in order: the swap deadline is set and has not passed, they have a
 * schedule, no active request, at least one eligible group, and every desired group is eligible and not their own.
 * Returns the context too, so the caller need not read it again.
 */
async function check(user, term, desired) {
  const deadline = swapDeadline(term);
  const label = termLabel(term);
  if (!deadline.set) return { refusal: { statusCode: 409, message: `${label} has no swap deadline set, so swap requests are not open.` } };
  if (deadline.passed) return { refusal: { statusCode: 409, message: `The swap deadline for ${label} (${deadline.day}) has passed.` } };
  const ctx = await context(user, term);
  const { schedule, eligibleGroups, active } = ctx;
  let refusal = null;
  if (active) refusal = { statusCode: 409, message: "You already have an active swap request. Withdraw it before submitting another." };
  else if (eligibleGroups.length === 0) refusal = { statusCode: 409, message: "No other group has exactly your courses, so there is no group to swap with." };
  else {
    const own = desired.filter((g) => g === schedule.groupNumber);
    const notEligible = desired.filter((g) => !eligibleGroups.includes(g));
    if (own.length) refusal = { statusCode: 400, message: `Group ${own[0]} is your own group.` };
    else if (notEligible.length) {
      refusal = { statusCode: 400, message: `You cannot swap into group ${notEligible.join(", ")}: it does not have exactly your courses. Eligible groups: ${eligibleGroups.join(", ")}.` };
    }
  }
  return { refusal, ctx };
}

/**
 * Submit a whole-schedule swap request for `user` into any of `desired` (group numbers, already validated as whole
 * numbers from 1, no repeats) in `term` (req 35). Checks the rules (check above; throws its refusal), stores the
 * snapshot of their group and course codes, marks their schedule "Swap Request Open" and notifies the students of the
 * desired groups who could complete it (req 117). Used by POST /api/swapRequests and by joining a friend's group.
 * Returns { request, currentSchedule }.
 */
async function submit(user, term, desired) {
  const { refusal, ctx } = await check(user, term, desired);
  if (refusal) throw httpError(refusal.statusCode, refusal.message);
  const { schedule, currentSchedule } = ctx;
  const codes = courseCodeSet(schedule);
  const desiredGroupNumbers = [...desired].sort((a, b) => a - b);
  let request;
  try {
    await SwapRequest.init(); // makes sure the one-open-request index exists before relying on it
    request = await SwapRequest.create({
      requester: user._id,
      academicTerm: term._id,
      groupNumberAtSubmission: schedule.groupNumber,
      courseCodeSet: codes,
      desiredGroupNumbers,
      status: "Open",
    });
  } catch (error) {
    // Two submissions at the same moment: the index lets only one be saved.
    if (error?.code === 11000) throw httpError(409, "You already have an active swap request. Withdraw it before submitting another.");
    throw error;
  }
  await NormalStudentSchedule.updateOne({ _id: schedule._id }, { $set: { status: "Swap Request Open" } });
  const students = await matchingStudents({ termId: term._id, groupNumbers: desiredGroupNumbers, courseCodes: codes, excludeStudentId: user._id });
  await NotificationService.notifyMany(students, NotificationService.TYPES.SWAP_REQUEST_AVAILABLE, "A whole-schedule swap request matching your group is open."); // req 117
  return { request, currentSchedule };
}

module.exports = { courseCodeSet, sameCodes, eligibleTemplates, matchingStudents, swapDeadline, termLabel, requestView, expireOverdue, context, check, submit };
