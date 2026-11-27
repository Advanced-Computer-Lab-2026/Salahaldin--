/**
 * controllers/SlotChangeRequestsController.js
 *
 * Request handlers for the `slotChangeRequests` resource: Advising Student
 * single-slot change requests (req 40-48). Each handler is wired to its
 * method, path and role guard in routes/SlotChangeRequestsRoutes.js, mounted
 * at /api/slotChangeRequests.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const SlotChangeRequest = require("../models/SlotChangeRequest");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const User = require("../models/User");
const WorkflowStatusService = require("../services/WorkflowStatusService");
const NotificationService = require("../services/NotificationService");
const { checkDeadline } = require("../services/SchedulingPreferenceService");
const { SLOT_TYPES, slotLabel } = require("../services/OfferingSlotsService");
const { readText, readChoice, readObjectId, submittedRange, escapeRegex } = require("../services/RequestReviewService");
const { courseGroups, swapGroup } = require("../services/AdvisingScheduleService");

// Handlers throw; ErrorHandlerMiddleware.js turns err.statusCode into the HTTP response.
function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const PREFERENCE_NOTE_MAX = 500;
// Stored schedule statuses that mean "the completed schedule is with the student for review".
// A schedule normally stays "Ready for Student Review" while requests are pending (req 48), and the
// workflow status shows "Change Request Pending" from the requests themselves (WorkflowStatusService).
// Older data may store "Change Request Pending" on the schedule, so it counts as the same stage.
const REVIEW_STATUSES = ["Ready for Student Review", "Change Request Pending"];

const termLabel = (term) => `${term.season} ${term.year}`;

const REQUEST_STATUSES = ["Pending", "Approved", "Rejected", "Withdrawn"];

const SEARCH_MAX = 100;
// req 44: a pattern that finds the text anywhere, ignoring case and spaces on both sides: "csen301", "csen 301"
// and "CSEN  301" all find "CSEN 301", and "ahmedsamir" finds "Ahmed Samir". The text is escaped, so a "." or "*"
// typed in the search box is an ordinary character, never a pattern.
function ignoringSpaces(text) {
  return new RegExp(text.replace(/\s+/g, "").split("").map(escapeRegex).join("\\s*"), "i");
}

// A slot reference ({ offering, slotId, type }) with the slot's group, day, time and room from its
// offering. `slot` is null when the offering no longer has that slot; the reference is still returned.
function slotView(ref, slot) {
  if (!ref || !ref.slotId) return null;
  return {
    offering: ref.offering,
    slotId: ref.slotId,
    type: ref.type,
    groupNumber: slot?.groupNumber ?? null,
    day: slot?.day ?? null,
    startTime: slot?.startTime ?? null,
    endTime: slot?.endTime ?? null,
    room: slot?.room ?? null,
    label: slot ? slotLabel(slot) : null, // e.g. "tutorial 4 (Monday 10:00–11:30)"
  };
}

// The Advisor's or Coordinator's answer (req 41): null while Pending, and for a Withdrawn request (the
// student withdrew it, nobody answered). An Approved answer names the exact replacement slot (req 48).
function responseView(request, { responder, replacementSlot }) {
  if (request.status !== "Approved" && request.status !== "Rejected") return null;
  return {
    decision: request.status,
    note: request.responseNote || "",
    respondedBy: responder ? { id: responder._id, fullName: responder.fullName, role: responder.role } : null,
    respondedAt: request.respondedAt || null,
    replacementSlot: request.status === "Approved" ? slotView(request.approvedReplacementSlot, replacementSlot) : null,
  };
}

// One request as the API returns it: its term, the course, the slot it is about (with its day, time and
// room), the student's note, and the Advisor's or Coordinator's response.
function requestView(request, { term, course, slot, responder = null, replacementSlot = null }) {
  return {
    id: request._id,
    status: request.status,
    academicTerm: term ? { id: term._id, label: termLabel(term) } : null,
    course: course ? { id: course._id, courseCode: course.courseCode, courseName: course.courseName } : null,
    currentSlot: slotView(request.currentSlot, slot),
    preferenceNote: request.preferenceNote || "",
    submittedAt: request.createdAt,
    updatedAt: request.updatedAt, // e.g. when it was withdrawn (req 42)
    response: responseView(request, { responder, replacementSlot }),
  };
}

// POST /api/slotChangeRequests — req 40 — Only while schedule is Ready for Student Review, before the advising deadline.
// An Advising Student asks for one assigned lecture, tutorial or lab of their completed schedule to be
// changed. This only records the request: the slot itself is changed by an Advisor or Coordinator when
// they approve it (req 48), never by the student.
// Body: { courseId, type: "Lecture" | "Tutorial" | "Lab", slotId, preferenceNote? (e.g. a preferred
//         group or day, up to 500 characters), academicTermId? (default: the current term) }
// 201 -> the request (Pending). 400 -> invalid body, or the course/slot is not on the student's schedule.
// 404 -> unknown term, or no schedule in that term. 409 -> the schedule is not Ready for Student Review,
// the advising deadline has passed, or a Pending request for the same slot already exists.
async function createRequest(req, res) {
  const body = req.body || {};
  const problems = [];
  if (!mongoose.isValidObjectId(body.courseId)) problems.push("courseId must be a course id.");
  if (!SLOT_TYPES.includes(body.type)) problems.push(`type must be one of: ${SLOT_TYPES.join(", ")}.`);
  if (!mongoose.isValidObjectId(body.slotId)) problems.push("slotId must be the id of your current slot.");
  if (body.academicTermId !== undefined && !mongoose.isValidObjectId(body.academicTermId)) {
    problems.push("academicTermId must be an academic term id.");
  }
  if (body.preferenceNote !== undefined && body.preferenceNote !== null && typeof body.preferenceNote !== "string") {
    problems.push("preferenceNote must be text.");
  }
  const preferenceNote = typeof body.preferenceNote === "string" ? body.preferenceNote.trim() : "";
  if (preferenceNote.length > PREFERENCE_NOTE_MAX) {
    problems.push(`preferenceNote must be at most ${PREFERENCE_NOTE_MAX} characters.`);
  }
  if (problems.length > 0) throw httpError(400, problems.join(" "));

  // The term: the one asked for, or the current term (as the schedule view does, req 31).
  const term = body.academicTermId
    ? await AcademicTerm.findById(body.academicTermId).lean()
    : await WorkflowStatusService.getCurrentTerm();
  if (!term) throw httpError(404, "Academic term not found");

  const schedule = await AdvisingStudentSchedule.findOne({ student: req.user._id, academicTerm: term._id }).lean();
  if (!schedule) throw httpError(404, `You have no schedule for ${termLabel(term)}.`);
  if (!REVIEW_STATUSES.includes(schedule.status)) {
    throw httpError(
      409,
      `You can only request a slot change while your schedule is Ready for Student Review. Your ${termLabel(term)} schedule is ${schedule.status}.`
    );
  }
  checkDeadline(term.advisingDeadline); // 409 "The advising deadline has passed"

  // The course must be on the schedule, and the slot must be one the student is assigned to, of that type.
  const entry = (schedule.courses || []).find((c) => String(c.course) === String(body.courseId));
  const course = await Course.findById(body.courseId).select("courseCode courseName").lean();
  if (!entry || !course) throw httpError(400, "That course is not on your schedule.");
  const assigned = (entry.slots || []).find((s) => String(s.slotId) === String(body.slotId));
  if (!assigned) {
    throw httpError(400, `That slot is not one of your assigned slots for ${course.courseCode}.`);
  }
  if (assigned.type !== body.type) {
    throw httpError(400, `That slot is your ${course.courseCode} ${assigned.type.toLowerCase()}, not a ${body.type.toLowerCase()}.`);
  }

  // One open request per slot: a second one for the same slot would only duplicate the first.
  const pending = await SlotChangeRequest.exists({ student: req.user._id, "currentSlot.slotId": assigned.slotId, status: "Pending" });
  if (pending) {
    throw httpError(409, `You already have a pending request to change this ${course.courseCode} ${assigned.type.toLowerCase()}. Wait for the answer or withdraw it first.`);
  }

  let request;
  try {
    request = await SlotChangeRequest.create({
      student: req.user._id,
      schedule: schedule._id,
      course: course._id,
      currentSlot: { offering: entry.offering, slotId: assigned.slotId, type: assigned.type },
      preferenceNote,
      status: "Pending",
    });
  } catch (error) {
    // Two submits at the same moment (a double click): the one-pending-request-per-slot index keeps only the first.
    if (error?.code === 11000) {
      throw httpError(409, `You already have a pending request to change this ${course.courseCode} ${assigned.type.toLowerCase()}. Wait for the answer or withdraw it first.`);
    }
    throw error;
  }
  // req 81: if the schedule was processed in the moment between reading it above and saving this request, the
  // request must not stay (processing checks again from its side too, so the two can never both go through).
  const still = await AdvisingStudentSchedule.findById(schedule._id).select("status").lean();
  if (!still || !REVIEW_STATUSES.includes(still.status)) {
    await SlotChangeRequest.deleteOne({ _id: request._id });
    throw httpError(409, `Your ${termLabel(term)} schedule was just processed, so a slot change can no longer be requested.`);
  }
  await NotificationService.notifySlotChangeSubmitted(req.user, course.courseCode, assigned.type); // req 119

  // The slot's day, time and room, so the response says exactly which session the request is about.
  const offering = await CourseOffering.findById(entry.offering).select("slots").lean();
  const slot = offering?.slots.find((s) => String(s._id) === String(assigned.slotId)) || null;
  res.status(201).json({ success: true, data: requestView(request, { term, course, slot }), error: null });
}

// GET /api/slotChangeRequests/mine — req 41 — My requests + Advisor/Coordinator response.
// Every slot-change request of the logged-in Advising Student, newest first, each with its status
// (Pending, Approved, Rejected or Withdrawn), the slot it asked to change, the student's note and the
// response: who answered (Advisor or Coordinator), when, their note, and for an Approved request the
// exact replacement slot. Only the student's own requests are ever returned.
// Query (optional): status (one of the four), academicTermId (only that term's requests).
// 200 -> { requests: [...], counts: { Pending, Approved, Rejected, Withdrawn } }. 400 -> invalid query.
async function getMyRequests(req, res) {
  const { status, academicTermId } = req.query;
  if (status !== undefined && !REQUEST_STATUSES.includes(status)) {
    throw httpError(400, `status must be one of: ${REQUEST_STATUSES.join(", ")}`);
  }
  if (academicTermId !== undefined && !mongoose.isValidObjectId(academicTermId)) {
    throw httpError(400, "academicTermId must be an academic term id");
  }

  // A request knows its schedule, and the schedule knows its term.
  const filter = { student: req.user._id };
  if (academicTermId) {
    const schedules = await AdvisingStudentSchedule.find({ student: req.user._id, academicTerm: academicTermId }).select("_id").lean();
    filter.schedule = { $in: schedules.map((s) => s._id) };
  }
  const all = await SlotChangeRequest.find(filter).sort({ createdAt: -1, _id: -1 }).lean();
  const requests = status ? all.filter((r) => r.status === status) : all;
  const rows = await requestRows(requests);
  // How many of each status, over all of the student's requests (in the chosen term), whatever the status filter.
  const counts = Object.fromEntries(REQUEST_STATUSES.map((s) => [s, all.filter((r) => r.status === s).length]));
  res.json({ success: true, data: { requests: rows, counts }, error: null });
}

// The requests as the API returns them (requestView), with everything their rows show (term, course, slot
// details, responder) loaded once for all of them. Used by req 41's list, req 42's withdrawal and req 43's list.
async function requestRows(requests) {
  const ids = (list) => [...new Set(list.filter(Boolean).map(String))];
  const [schedules, courses, responders, offerings] = await Promise.all([
    AdvisingStudentSchedule.find({ _id: { $in: ids(requests.map((r) => r.schedule)) } }).select("academicTerm").lean(),
    Course.find({ _id: { $in: ids(requests.map((r) => r.course)) } }).select("courseCode courseName").lean(),
    User.find({ _id: { $in: ids(requests.map((r) => r.respondedBy)) } }).select("fullName role").lean(),
    CourseOffering.find({
      _id: { $in: ids(requests.flatMap((r) => [r.currentSlot?.offering, r.approvedReplacementSlot?.offering])) },
    })
      .select("slots")
      .lean(),
  ]);
  const terms = await AcademicTerm.find({ _id: { $in: ids(schedules.map((s) => s.academicTerm)) } }).select("year season").lean();

  const byId = (docs) => new Map(docs.map((d) => [String(d._id), d]));
  const termOf = new Map(schedules.map((s) => [String(s._id), byId(terms).get(String(s.academicTerm)) || null]));
  const courseById = byId(courses);
  const responderById = byId(responders);
  const slotById = new Map(offerings.flatMap((o) => o.slots.map((s) => [String(s._id), s])));
  const slotOf = (ref) => (ref?.slotId ? slotById.get(String(ref.slotId)) || null : null);

  return requests.map((r) =>
    requestView(r, {
      term: termOf.get(String(r.schedule)) || null,
      course: courseById.get(String(r.course)) || null,
      slot: slotOf(r.currentSlot),
      responder: responderById.get(String(r.respondedBy)) || null,
      replacementSlot: slotOf(r.approvedReplacementSlot),
    })
  );
}

// DELETE /api/slotChangeRequests/:id — req 42 — Withdraw my own Pending request.
// Only the Advising Student who sent it, and only while it is Pending. One conditional write turns Pending into
// Withdrawn, so a double click, or a withdrawal racing an Advisor's decision (req 48), can never both succeed.
// Nothing else changes: a request never moves the student (only an approval does, req 48), so no seat or schedule
// is touched. The student's assigned Advisor is notified (req 119). The workflow status follows by itself: with no
// Pending request left it goes from "Change Request Pending" back to "Ready for Student Review".
// 200 -> the request, same shape as GET /mine (status Withdrawn; updatedAt is when it was withdrawn).
// 400 -> bad id. 404 -> no such request, or not this student's. 409 -> already Approved, Rejected or Withdrawn.
async function withdrawRequest(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid slot-change request id");
  const mine = { _id: id, student: req.user._id };
  const withdrawn = await SlotChangeRequest.findOneAndUpdate(
    { ...mine, status: "Pending" },
    { $set: { status: "Withdrawn" } },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!withdrawn) {
    const existing = await SlotChangeRequest.findOne(mine).select("status").lean();
    // Another student's request reads as "not found", so its existence is never revealed.
    if (!existing) throw httpError(404, "Slot-change request not found");
    throw httpError(409, `Only a Pending request can be withdrawn. This request is already ${existing.status}.`);
  }

  const [row] = await requestRows([withdrawn]);
  await NotificationService.notifySlotChangeWithdrawn(req.user, row.course?.courseCode || "a course", withdrawn.currentSlot.type); // req 119
  res.json({ success: true, data: row, error: null });
}

// GET /api/slotChangeRequests — req 43,44,45,46 — Advisor (own students) / Coordinator (all) list, search, filter.
// req 43: the advising students' slot-change requests, newest first, in every status (Pending, Approved, Rejected,
// Withdrawn). An Advisor gets only the requests of the students currently assigned to them; a Coordinator gets
// every request. Each row has the same fields as GET /mine (req 41), plus the student and their assigned advisor.
// req 44: optional ?search= finds requests by the student's ID, the student's name or the course code. Part of the
// text is enough, and case and spaces are ignored (the same rules as the list page's search), so "52-103" finds
// 52-10303, "ahmed sam" finds Ahmed Samir and "csen301" finds CSEN 301. A blank search lists everything. The search
// only narrows the list: an Advisor still sees only their own students' requests.
// req 45: optional filters, the same names and rules as the removal-request list (req 67):
//   status                       Pending | Approved | Rejected | Withdrawn
//   advisor                      an Advisor's user id: the requests of the students assigned to that Advisor (the
//                                row's advisor column). For an Advisor, another Advisor's id gives an empty list.
//   course                       a course id
//   submittedFrom, submittedTo   YYYY-MM-DD, Cairo calendar days, both included; either one alone is fine
// Search and filters all combine (AND); a blank one is ignored. total is the number of requests returned.
// (Opening one request, req 46, is separate.)
// 200 -> { requests: [{ ...req 41 row, student: { id, fullName, studentId, gucEmail } | null,
//                       advisor: { id, fullName, gucEmail } | null }], total }
// 400 -> a parameter sent more than once, search over 100 characters, an unknown status, an advisor or course that
// is not an id, a date not written as YYYY-MM-DD or not a real date, or submittedFrom after submittedTo.
async function listRequests(req, res) {
  // Every parameter is checked before anything is read, so a bad one is always a 400.
  const search = readText(req.query, "search"); // trimmed; 400 if repeated
  if (search.length > SEARCH_MAX) throw httpError(400, `search must be at most ${SEARCH_MAX} characters`);
  const status = readChoice(req.query, "status", REQUEST_STATUSES);
  const advisor = readObjectId(req.query, "advisor");
  const course = readObjectId(req.query, "course");
  const submitted = submittedRange(req.query); // { $gte, $lt } or null

  const conditions = [];
  if (status) conditions.push({ status });
  if (course) conditions.push({ course });
  if (submitted) conditions.push({ createdAt: submitted });
  if (advisor) {
    // The same "whose student" as the advisor column: the students assigned to that Advisor now.
    const students = await User.find({ assignedAdvisor: advisor }).select("_id").lean();
    conditions.push({ student: { $in: students.map((s) => s._id) } });
  }
  if (req.user.role === "Advisor") {
    // "Their students" means the students assigned to them now, so a reassigned student's requests move with them.
    const students = await User.find({ assignedAdvisor: req.user._id }).select("_id").lean();
    conditions.push({ student: { $in: students.map((s) => s._id) } });
  }
  if (search) {
    const pattern = ignoringSpaces(search);
    const [students, courses] = await Promise.all([
      User.find({ $or: [{ studentId: pattern }, { fullName: pattern }] }).select("_id").lean(),
      Course.find({ courseCode: pattern }).select("_id").lean(),
    ]);
    conditions.push({ $or: [{ student: { $in: students.map((s) => s._id) } }, { course: { $in: courses.map((c) => c._id) } }] });
  }
  const filter = conditions.length ? { $and: conditions } : {};
  const requests = await SlotChangeRequest.find(filter).sort({ createdAt: -1, _id: -1 }).lean();
  const list = await staffRows(requests);
  res.json({ success: true, data: { requests: list, total: list.length }, error: null });
}

// The rows the Advisor and Coordinator see (req 43, 46): the student's row (requestRows, req 41) plus who the student
// is and their currently assigned Advisor.
async function staffRows(requests) {
  const ids = (list) => [...new Set(list.filter(Boolean).map(String))];
  const [rows, students] = await Promise.all([
    requestRows(requests),
    User.find({ _id: { $in: ids(requests.map((r) => r.student)) } }).select("fullName studentId gucEmail assignedAdvisor").lean(),
  ]);
  const advisors = await User.find({ _id: { $in: ids(students.map((s) => s.assignedAdvisor)) } }).select("fullName gucEmail").lean();
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const advisorById = new Map(advisors.map((a) => [String(a._id), a]));

  return rows.map((row, i) => {
    const student = studentById.get(String(requests[i].student)) || null;
    const advisor = student ? advisorById.get(String(student.assignedAdvisor)) || null : null;
    return {
      ...row,
      student: student ? { id: student._id, fullName: student.fullName, studentId: student.studentId ?? null, gucEmail: student.gucEmail } : null,
      advisor: advisor ? { id: advisor._id, fullName: advisor.fullName, gucEmail: advisor.gucEmail } : null,
    };
  });
}

// GET /api/slotChangeRequests/:id — req 46 — Open one request picked from the list, search or filter results (req 43-45).
// The same row as the list, plus what the Advisor or Coordinator needs to judge it:
//   studentAdvising   the student's major, semester, academic standing and why they are an advising student
//   schedule          the schedule the request is about: its term, its stored status and the workflow status
//                     everyone else sees (e.g. "Change Request Pending" while a request waits)
//   courseSlots       the student's sessions of this course on that schedule now (lecture, tutorial, lab), with day,
//                     time and room; isRequested marks the one the request asks to change (none if it has moved since)
// An Advisor opens only the requests of the students assigned to them; another student's request reads as "not
// found", as in the list. A Coordinator opens any request. Read-only: deciding is req 48.
// 200 -> the request. 400 -> bad id. 404 -> no such request, or not one of this Advisor's students.
async function getRequest(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid slot-change request id");
  const request = await SlotChangeRequest.findById(id).lean();
  const student = request
    ? await User.findById(request.student).select("role fullName major currentSemester academicStanding advisingReason assignedAdvisor updatedAt").lean()
    : null;
  if (!request || (req.user.role === "Advisor" && String(student?.assignedAdvisor || "") !== String(req.user._id))) {
    throw httpError(404, "Slot-change request not found");
  }

  const schedule = await AdvisingStudentSchedule.findById(request.schedule).select("academicTerm status courses").lean();
  const [[row], term, offering] = await Promise.all([
    staffRows([request]),
    schedule ? AcademicTerm.findById(schedule.academicTerm).select("year season").lean() : null,
    CourseOffering.findById(request.currentSlot?.offering).select("slots").lean(),
  ]);
  // Only for a term that still exists: computeForStudents answers a missing term with a 404 of its own.
  const workflow = student && term ? await WorkflowStatusService.computeForStudents([student], { academicTermId: term._id }) : null;

  // The student's sessions of this course now. A session in another offering than the request's (rare) has no details.
  const entry = (schedule?.courses || []).find((c) => String(c.course) === String(request.course));
  const slotById = new Map((offering?.slots || []).map((s) => [String(s._id), s]));
  const courseSlots = (entry?.slots || [])
    .map((s) => ({
      ...slotView({ offering: entry.offering, slotId: s.slotId, type: s.type }, slotById.get(String(s.slotId)) || null),
      isRequested: String(s.slotId) === String(request.currentSlot?.slotId),
    }))
    .sort((a, b) => SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type));

  res.json({
    success: true,
    data: {
      ...row,
      studentAdvising: student
        ? {
            major: student.major ?? null,
            currentSemester: student.currentSemester ?? null,
            academicStanding: student.academicStanding ?? null,
            advisingReason: student.advisingReason ?? null,
          }
        : null,
      schedule: schedule
        ? {
            id: schedule._id,
            academicTerm: term ? { id: term._id, label: termLabel(term) } : null,
            status: schedule.status,
            workflowStatus: workflow?.get(String(student._id))?.status ?? null,
          }
        : null,
      courseSlots,
    },
    error: null,
  });
}

// GET /api/slotChangeRequests/:id/alternatives — req 47 — Compare current slot vs. alternatives, remaining seats, clashes.
// For a Pending request: the group the student holds now (`current`) and every other group of the same type open to
// them (`alternatives`), worked out like req 75 (AdvisingScheduleService.courseGroups) so it matches what req 76/77 allow.
// Tutorials and labs are only offered from the student's lecture group; a lecture request lists every open lecture group.
// Each group has its sessions (day, time, room, maxCapacity, assignedCount, remainingCapacity), remainingCapacity for the
// whole group (its fullest session), isFull, and clashes: the student's other sessions it overlaps (the slot being
// replaced is left out). For a lecture request, attachedGroups lists the student's tutorial and lab groups that belong to
// the current lecture group: the lecture can't change alone while there are any (req 48, as req 77); it is always empty
// for a tutorial or lab request. isAvailable = not full, no clash and nothing attached; available alternatives come first.
// An Advisor opens only their own students' requests (another's reads as not found), a Coordinator any. Read-only.
// 200 -> { request, student, academicTerm, course, type, current, alternatives, summary: { alternatives, available } }
// 400 -> bad id. 404 -> no such request, or not one of this Advisor's students.
// 409 -> the request is not Pending, or the requested slot is no longer on the student's schedule.
async function getAlternatives(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid slot-change request id");
  const request = await SlotChangeRequest.findById(id).lean();
  const student = request
    ? await User.findById(request.student).select("role fullName studentId major currentSemester assignedAdvisor").lean()
    : null;
  if (!request || !student || (req.user.role === "Advisor" && String(student.assignedAdvisor || "") !== String(req.user._id))) {
    throw httpError(404, "Slot-change request not found");
  }
  if (request.status !== "Pending") {
    throw httpError(409, `This request is ${request.status}; only a Pending request is compared with alternatives`);
  }

  const schedule = await AdvisingStudentSchedule.findById(request.schedule).select("academicTerm status courses").lean();
  const entry = (schedule?.courses || []).find((c) => String(c.course) === String(request.course));
  const held = (entry?.slots || []).find((s) => String(s.slotId) === String(request.currentSlot?.slotId));
  if (!held) {
    throw httpError(409, "The requested slot is no longer on the student's schedule; it was changed after the request was made");
  }

  const [{ offering, groups }, term] = await Promise.all([
    courseGroups(student, schedule, entry),
    AcademicTerm.findById(schedule.academicTerm).select("year season").lean(),
  ]);
  const type = held.type;
  const holdsSession = (group) => group.sessions.some((s) => String(s.slotId) === String(held.slotId));

  // The held group, from the open groups; if it is no longer open to the student (e.g. their semester changed), it is
  // still shown from the offering, without clashes, so the advisor sees what is being replaced.
  let current = groups.find((g) => g.type === type && holdsSession(g));
  if (!current) {
    const heldSlot = (offering.slots || []).find((s) => String(s._id) === String(held.slotId));
    const sessions = (offering.slots || [])
      .filter((s) => s.type === type && s.groupNumber === heldSlot?.groupNumber)
      .map((s) => ({ slotId: s._id, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room, maxCapacity: s.maxCapacity, assignedCount: s.assignedCount, remainingCapacity: s.remainingCapacity }));
    const remainingCapacity = sessions.length ? Math.min(...sessions.map((s) => s.remainingCapacity)) : null;
    current = { type, groupNumber: heldSlot?.groupNumber ?? null, lectureGroup: heldSlot?.lectureGroup, sessions, remainingCapacity, isFull: !(remainingCapacity > 0), isAssigned: true, clashes: [] };
  }

  const lectureGroup = groups.find((g) => g.type === "Lecture" && g.isAssigned)?.groupNumber;
  // The tutorials and labs the student holds that would be left in another lecture group if only the lecture changed.
  const attachedTo = (alternative) => (type !== "Lecture"
    ? []
    : groups
      .filter((g) => g.type !== "Lecture" && g.isAssigned && g.lectureGroup !== undefined && g.lectureGroup !== null && g.lectureGroup !== alternative.groupNumber)
      .map((g) => ({ type: g.type, groupNumber: g.groupNumber })));
  const alternatives = groups
    .filter((g) => g.type === type && !holdsSession(g))
    .filter((g) => type === "Lecture" || g.lectureGroup === undefined || g.lectureGroup === null || g.lectureGroup === lectureGroup)
    .map((g) => {
      const attachedGroups = attachedTo(g);
      return { ...g, attachedGroups, isAvailable: !g.isFull && g.clashes.length === 0 && attachedGroups.length === 0 };
    })
    .sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable) || a.groupNumber - b.groupNumber);

  res.json({
    success: true,
    data: {
      request: { id: request._id, status: request.status, preferenceNote: request.preferenceNote || "", submittedAt: request.createdAt },
      student: { id: student._id, fullName: student.fullName, studentId: student.studentId },
      academicTerm: term ? { id: term._id, label: termLabel(term) } : null,
      course: { id: offering.course._id, courseCode: offering.course.courseCode, courseName: offering.course.courseName },
      type,
      current,
      alternatives,
      summary: { alternatives: alternatives.length, available: alternatives.filter((g) => g.isAvailable).length },
    },
    error: null,
  });
}

const DECISIONS = ["Approved", "Rejected"];
const RESPONSE_NOTE_MAX = 1000; // the same limit as the other request decisions (RequestReviewService)

// POST /api/slotChangeRequests/:id/decide — req 48 — Approve (pick exact replacement slot, revalidate + atomic capacity update) or reject.
// Body: { decision: "Approved" | "Rejected", replacementSlotId (required to approve), responseNote? (up to 1000 characters) }
// The same decision values as the other requests (req 69, 87); here the note is optional.
// Reject: the request becomes Rejected with the note; the schedule is not touched.
// Approve: replacementSlotId is the exact slot picked from the alternatives (req 47). It is checked again now (open to
// the student, of the same type, from the student's lecture group, not full, no clash), and the student's whole
// current group is swapped for the chosen slot's group (every session, as req 79 expects) together with both groups'
// seats, atomically (AdvisingScheduleService.swapGroup), so the same last seat can't be given twice. A lecture can't
// change while the student's tutorial or lab belongs to it (as req 77). The request is claimed first (Pending -> decided),
// so two people can't decide it; if the swap fails it goes back to Pending.
// The schedule stays Ready for Student Review: it is processed later (req 81), once no request is Pending.
// The student is notified of the decision. An Advisor decides only their own students' requests, a Coordinator any.
// 200 -> the request (the same row as the list, req 43) with its response. 400 -> bad body or a replacement slot
// the student can't be moved to. 404 -> no such request, or another Advisor's student.
// 409 -> not Pending, the schedule is no longer under review, the requested slot has moved, the replacement is the
// current group, of another lecture group, full or clashing, a lecture with its tutorial/lab attached, or a
// concurrent change.
async function decideRequest(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid slot-change request id");
  const body = req.body || {};
  const problems = [];
  if (!DECISIONS.includes(body.decision)) problems.push(`decision must be one of: ${DECISIONS.join(", ")}.`);
  let responseNote = "";
  if (body.responseNote !== undefined && body.responseNote !== null) {
    if (typeof body.responseNote !== "string") problems.push("responseNote must be text.");
    else responseNote = body.responseNote.trim();
    if (responseNote.length > RESPONSE_NOTE_MAX) problems.push(`responseNote must be at most ${RESPONSE_NOTE_MAX} characters.`);
  }
  const approved = body.decision === "Approved";
  if (approved && !mongoose.isValidObjectId(body.replacementSlotId)) {
    problems.push("replacementSlotId must be the id of the slot to move the student to (see GET /:id/alternatives).");
  }
  if (problems.length > 0) throw httpError(400, problems.join(" "));

  const request = await SlotChangeRequest.findById(id).lean();
  const student = request
    ? await User.findById(request.student).select("role fullName studentId major currentSemester assignedAdvisor").lean()
    : null;
  if (!request || !student || (req.user.role === "Advisor" && String(student.assignedAdvisor || "") !== String(req.user._id))) {
    throw httpError(404, "Slot-change request not found");
  }
  if (request.status !== "Pending") {
    throw httpError(409, `Only a Pending request can be decided. This request is already ${request.status}.`);
  }

  const schedule = await AdvisingStudentSchedule.findById(request.schedule).select("academicTerm status courses").lean();
  if (!schedule || !REVIEW_STATUSES.includes(schedule.status)) {
    throw httpError(409, `The schedule is ${schedule ? schedule.status : "missing"}; a request can only be decided while it is Ready for Student Review`);
  }
  const entry = schedule.courses.find((c) => String(c.course) === String(request.course));
  const held = (entry?.slots || []).find((s) => String(s.slotId) === String(request.currentSlot?.slotId));
  if (!held) {
    throw httpError(409, "The requested slot is no longer on the student's schedule; it was changed after the request was made");
  }
  const course = await Course.findById(request.course).select("courseCode").lean();
  const courseCode = course?.courseCode || "the course";
  const type = held.type;

  // Approve: the chosen slot's group, checked again against today's seats and the student's schedule.
  let group = null;
  if (approved) {
    const slotId = body.replacementSlotId.toLowerCase();
    const { groups } = await courseGroups(student, schedule, entry);
    group = groups.find((g) => g.sessions.some((s) => String(s.slotId) === slotId));
    if (!group) throw httpError(400, `replacementSlotId is not a ${courseCode} slot this student can be moved to (see GET /:id/alternatives)`);
    if (group.type !== type) throw httpError(400, `The request is about a ${type.toLowerCase()}; pick a ${type.toLowerCase()} to replace it`);
    const name = type === "Lecture" ? `lecture group ${group.groupNumber}` : `${type.toLowerCase()} ${group.groupNumber}`;
    if (group.isAssigned) throw httpError(409, `The student already has ${courseCode} ${name}`);
    const lectureGroup = groups.find((g) => g.type === "Lecture" && g.isAssigned)?.groupNumber;
    if (type === "Lecture") {
      const attached = groups.filter((g) => g.type !== "Lecture" && g.isAssigned && g.lectureGroup !== group.groupNumber);
      if (attached.length > 0) {
        throw httpError(409, `The student's ${courseCode} ${attached.map((g) => `${g.type.toLowerCase()} ${g.groupNumber}`).join(" and ")} belong to the current lecture group, so the lecture group can't change alone; reject the request and explain in the note`);
      }
    } else if (group.lectureGroup !== undefined && group.lectureGroup !== null && group.lectureGroup !== lectureGroup) {
      throw httpError(409, `${courseCode} ${name} belongs to lecture group ${group.lectureGroup}, but the student has lecture group ${lectureGroup ?? "none"}`);
    }
    if (group.clashes.length > 0) {
      const clash = group.clashes.map((c) => `${c.courseCode} ${c.type.toLowerCase()} ${c.groupNumber} (${c.day} ${c.startTime}–${c.endTime})`);
      throw httpError(409, `${courseCode} ${name} overlaps the student's ${clash.join(", ")}`);
    }
    if (group.isFull) throw httpError(409, `${courseCode} ${name} is full`);
    group.label = `${courseCode} ${name}`;
  }

  // Claim the request first, so only one decision is ever made.
  const decision = {
    status: body.decision,
    responseNote,
    respondedBy: req.user._id,
    respondedAt: new Date(),
    ...(approved ? { approvedReplacementSlot: { offering: entry.offering, slotId: body.replacementSlotId, type } } : {}),
  };
  const decided = await SlotChangeRequest.findOneAndUpdate(
    { _id: id, status: "Pending" },
    { $set: decision },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!decided) throw httpError(409, "Someone else decided or withdrew this request a moment ago; reload it");

  if (approved) {
    try {
      await swapGroup({ schedule, entry, type, group, statuses: REVIEW_STATUSES, label: group.label, what: "schedule" });
    } catch (error) {
      await SlotChangeRequest.updateOne(
        { _id: id, status: "Approved" },
        { $set: { status: "Pending" }, $unset: { responseNote: "", respondedBy: "", respondedAt: "", approvedReplacementSlot: "" } }
      );
      throw error;
    }
  }

  await NotificationService.notifySlotChangeDecision(student._id, courseCode, approved); // the student learns the decision
  const [row] = await staffRows([decided]);
  res.json({ success: true, data: row, error: null });
}

module.exports = {
  createRequest,
  getMyRequests,
  withdrawRequest,
  listRequests,
  getRequest,
  getAlternatives,
  decideRequest,
};
