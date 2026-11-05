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
const { checkDeadline } = require("../services/SchedulingPreferenceService");
const { SLOT_TYPES, slotLabel } = require("../services/OfferingSlotsService");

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

// The rows of a list of requests (req 41, 43): everything they show, loaded once for all of them.
// withPeople adds the student and their assigned Advisor, for the staff list (req 43).
async function requestRows(requests, { withPeople = false } = {}) {
  const ids = (list) => [...new Set(list.filter(Boolean).map(String))];
  const [schedules, courses, responders, offerings, students] = await Promise.all([
    AdvisingStudentSchedule.find({ _id: { $in: ids(requests.map((r) => r.schedule)) } }).select("academicTerm").lean(),
    Course.find({ _id: { $in: ids(requests.map((r) => r.course)) } }).select("courseCode courseName").lean(),
    User.find({ _id: { $in: ids(requests.map((r) => r.respondedBy)) } }).select("fullName role").lean(),
    CourseOffering.find({
      _id: { $in: ids(requests.flatMap((r) => [r.currentSlot?.offering, r.approvedReplacementSlot?.offering])) },
    })
      .select("slots")
      .lean(),
    withPeople
      ? User.find({ _id: { $in: ids(requests.map((r) => r.student)) } }).select("fullName studentId gucEmail assignedAdvisor").lean()
      : [],
  ]);
  const [terms, advisors] = await Promise.all([
    AcademicTerm.find({ _id: { $in: ids(schedules.map((s) => s.academicTerm)) } }).select("year season").lean(),
    withPeople ? User.find({ _id: { $in: ids(students.map((s) => s.assignedAdvisor)) } }).select("fullName gucEmail").lean() : [],
  ]);

  const byId = (docs) => new Map(docs.map((d) => [String(d._id), d]));
  const termOf = new Map(schedules.map((s) => [String(s._id), byId(terms).get(String(s.academicTerm)) || null]));
  const courseById = byId(courses);
  const responderById = byId(responders);
  const studentById = byId(students);
  const advisorById = byId(advisors);
  const slotById = new Map(offerings.flatMap((o) => o.slots.map((s) => [String(s._id), s])));
  const slotOf = (ref) => (ref?.slotId ? slotById.get(String(ref.slotId)) || null : null);
  const personView = (user, extra = {}) => (user ? { id: user._id, fullName: user.fullName, gucEmail: user.gucEmail, ...extra } : null);

  return requests.map((r) => {
    const row = requestView(r, {
      term: termOf.get(String(r.schedule)) || null,
      course: courseById.get(String(r.course)) || null,
      slot: slotOf(r.currentSlot),
      responder: responderById.get(String(r.respondedBy)) || null,
      replacementSlot: slotOf(r.approvedReplacementSlot),
    });
    if (!withPeople) return row;
    const student = studentById.get(String(r.student));
    return {
      ...row,
      student: personView(student, { studentId: student?.studentId || null }),
      advisor: personView(student ? advisorById.get(String(student.assignedAdvisor)) : null),
    };
  });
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

  const request = await SlotChangeRequest.create({
    student: req.user._id,
    schedule: schedule._id,
    course: course._id,
    currentSlot: { offering: entry.offering, slotId: assigned.slotId, type: assigned.type },
    preferenceNote,
    status: "Pending",
  });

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

// DELETE /api/slotChangeRequests/:id — req 42 — Withdraw my own Pending request.
async function withdrawRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/slotChangeRequests — req 43,44,45,46 — Advisor (own students) / Coordinator (all) list, search, filter.
// req 43: an Advisor sees the requests of the advising students currently assigned to them; a Coordinator
// sees every advising student's requests. Newest first. Search (req 44) and filters (req 45) are not here yet.
// 200 -> { requests: [same shape as /mine, plus student: { id, fullName, studentId, gucEmail } and
//          advisor: { id, fullName, gucEmail } (the student's assigned Advisor, or null)], total }
async function listRequests(req, res) {
  const filter = {};
  if (req.user.role === "Advisor") {
    const students = await User.find({ role: "AdvisingStudent", assignedAdvisor: req.user._id }).select("_id").lean();
    filter.student = { $in: students.map((s) => s._id) };
  }
  const requests = await SlotChangeRequest.find(filter).sort({ createdAt: -1, _id: -1 }).lean();
  const rows = await requestRows(requests, { withPeople: true });
  res.json({ success: true, data: { requests: rows, total: rows.length }, error: null });
}

// GET /api/slotChangeRequests/:id/alternatives — req 47 — Compare current slot vs. alternatives, remaining seats, clashes.
async function getAlternatives(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/slotChangeRequests/:id/decide — req 48 — Approve (pick exact replacement slot, revalidate + atomic capacity update) or reject.
async function decideRequest(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createRequest,
  getMyRequests,
  withdrawRequest,
  listRequests,
  getAlternatives,
  decideRequest,
};
