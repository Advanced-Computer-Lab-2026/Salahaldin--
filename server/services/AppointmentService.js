/**
 * Appointment booking, approval, cancellation and audit behavior.
 * Students book a published one-to-one Cairo-time slot; a host's office-hours
 * document atomically reserves it while the request is Pending or Approved.
 * A student can have active appointments with several hosts, but only one with
 * each host, and never two at overlapping times.
 * Hosts: the Coordinator (any student), an Advising Student's assigned Advisor,
 * and (Sprint 3) an Instructor, for the students they teach this term.
 */

const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const AdvisorOfficeHours = require("../models/AdvisorOfficeHours");
const User = require("../models/User");
const OfficeHoursService = require("./OfficeHoursService");
const NotificationService = require("./NotificationService");
const EmailService = require("./EmailService");
const InstructorService = require("./InstructorService");

const ACTIVE_STATUSES = ["Pending", "Approved", "CancellationRequested"];
const STUDENT_ROLES = ["NormalStudent", "AdvisingStudent"];
const HOST_ORDER = ["Advisor", "Coordinator", "Instructor"]; // the host roles, in the order a student's list shows them
const TEACHING_ROLES = ["Lecturer", "TA"];
const DEFAULT_REJECTION_MESSAGE = "Your appointment request was not approved. Please choose another available day or time.";
const PENDING_EXPIRY_MESSAGE = "This appointment request expired because its scheduled time passed without a decision. Please choose another available time.";

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// A finished appointment (its end time passed, or closePastAppointments already closed it) can only be marked
// Completed or NoShow: it can't be cancelled, rescheduled or asked to be cancelled any more.
function assertNotOver(appointment) {
  if (ACTIVE_STATUSES.includes(appointment.status) && (appointment.isActive === false || appointment.endAt <= new Date())) {
    throw httpError(409, "This appointment time has already passed.");
  }
}

function asId(value) {
  return String(value?._id ?? value);
}

function cleanText(value, field, maxLength, required = false) {
  if (value === undefined || value === null) {
    if (required) throw httpError(400, `${field} is required.`);
    return "";
  }
  if (typeof value !== "string") throw httpError(400, `${field} must be text.`);
  const result = value.trim();
  if (required && !result) throw httpError(400, `${field} is required.`);
  if (result.length > maxLength) throw httpError(400, `${field} must be at most ${maxLength} characters.`);
  return result;
}

function parseStartAt(value) {
  if (typeof value !== "string" || !/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    throw httpError(400, "startAt must be an ISO timestamp with a timezone, such as 2026-12-10T09:00:00+02:00.");
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw httpError(400, "startAt must be a valid date and time.");
  return date;
}

function event(action, fromStatus, toStatus, actor, message = "") {
  return { action, fromStatus, toStatus, actor, message, at: new Date() };
}

function serialize(appointment) {
  const person = (value) => value && typeof value === "object" && value.fullName
    ? { id: value._id, fullName: value.fullName, gucEmail: value.gucEmail, role: value.role, studentId: value.studentId ?? null }
    : value;
  return {
    id: appointment._id,
    student: person(appointment.student),
    host: person(appointment.host),
    startAt: appointment.startAt,
    endAt: appointment.endAt,
    officeLocation: appointment.officeLocation,
    note: appointment.note || "",
    status: appointment.status,
    cancellationMessage: appointment.cancellationMessage || "",
    history: (appointment.history || []).map((item) => ({
      action: item.action,
      fromStatus: item.fromStatus,
      toStatus: item.toStatus,
      actor: item.actor,
      message: item.message || "",
      at: item.at,
    })),
    reminderSentAt: appointment.reminderSentAt || null,
    createdAt: appointment.createdAt,
    updatedAt: appointment.updatedAt,
  };
}

async function notifyPeople(people, type, subject, message, actorId = null) {
  const unique = new Map();
  for (const person of people.filter(Boolean)) unique.set(asId(person), person);
  const recipients = [...unique.values()].filter((person) => actorId === null || asId(person) !== asId(actorId));
  await Promise.all(recipients.flatMap((person) => [
    NotificationService.notify(person, type, message),
    EmailService.sendAppointmentEmail(person.gucEmail, subject, message),
  ]));
}

async function closePastAppointments(now = new Date(), studentId = null) {
  const scope = studentId ? { student: studentId } : {};
  let closed = 0;
  const pending = await Appointment.find({
    ...scope,
    status: "Pending",
    isActive: true,
    startAt: { $lte: now },
  }).select("_id student host startAt").lean();

  for (const row of pending) {
    const appointment = await Appointment.findOneAndUpdate(
      { _id: row._id, status: "Pending", isActive: true, startAt: { $lte: now } },
      {
        $set: { status: "Expired", isActive: false },
        $push: { history: event("PendingRequestExpired", "Pending", "Expired", null, PENDING_EXPIRY_MESSAGE) },
      },
      { returnDocument: "after" }
    ).populate([
      { path: "student", select: "fullName gucEmail role studentId" },
      { path: "host", select: "fullName gucEmail role" },
    ]);
    if (!appointment) continue;
    await OfficeHoursService.releaseSlot(row.host, row._id, row.startAt);
    await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_CANCELLED,
      "Appointment request expired", PENDING_EXPIRY_MESSAGE);
    closed += 1;
  }

  const elapsed = await Appointment.find({
    ...scope,
    status: { $in: ["Approved", "CancellationRequested"] },
    isActive: true,
    endAt: { $lte: now },
  }).select("_id student host startAt status").lean();

  for (const row of elapsed) {
    const appointment = await Appointment.findOneAndUpdate(
      { _id: row._id, status: row.status, isActive: true, endAt: { $lte: now } },
      {
        $set: { status: "Approved", isActive: false },
        $push: { history: event("AppointmentPastDue", row.status, "Approved", null, "The appointment time passed. The host can still record it as completed or no-show.") },
      },
      { returnDocument: "after" }
    );
    if (!appointment) continue;
    await OfficeHoursService.releaseSlot(row.host, row._id, row.startAt);
    closed += 1;
  }

  if (!studentId) await OfficeHoursService.prunePastReservations(now);
  return closed;
}

function appointmentMessage(appointment, prefix) {
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: OfficeHoursService.TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(appointment.startAt);
  return `${prefix} ${when} at ${appointment.officeLocation}.`;
}

// Who can host office hours: the Coordinator, an Advisor in the advising system, and an Instructor with a teaching
// role (Lecturer or TA). Inactive accounts never host.
async function getHost(hostId) {
  if (!mongoose.isValidObjectId(hostId)) throw httpError(400, "Invalid host id.");
  const host = await User.findById(hostId).select("fullName gucEmail role isActive inAdvisingSystem teachingRole").lean();
  const canHost =
    host &&
    host.isActive !== false &&
    (host.role === "Coordinator" ||
      (host.role === "Advisor" && host.inAdvisingSystem === true) ||
      (host.role === "Instructor" && TEACHING_ROLES.includes(host.teachingRole)));
  if (!canHost) throw httpError(404, "That host is not available for appointments.");
  return host;
}

// The hosts a student may book, with published office hours: the Coordinator, an Advising Student's assigned
// Advisor, and the instructors who teach the student this term (InstructorService.instructorsOfStudent). Listed
// Advisor first, then the Coordinator, then instructors by name; an instructor also carries teachingRole and the
// courses they teach this student.
async function getEligibleHosts(student) {
  if (!STUDENT_ROLES.includes(student.role)) throw httpError(403, "Only students can book office-hour appointments.");
  const clauses = [{ role: "Coordinator", isActive: { $ne: false } }];
  if (student.role === "AdvisingStudent" && student.assignedAdvisor) {
    clauses.push({ _id: student.assignedAdvisor, role: "Advisor", isActive: { $ne: false }, inAdvisingSystem: true });
  }
  const teaching = await InstructorService.instructorsOfStudent(student);
  const coursesOf = new Map(teaching.map((row) => [asId(row.instructor._id), row.courses]));
  if (teaching.length) clauses.push({ _id: { $in: teaching.map((row) => row.instructor._id) } });
  const users = await User.find({ $or: clauses }).select("fullName gucEmail role teachingRole").lean();
  if (users.length === 0) return [];
  users.sort((a, b) => HOST_ORDER.indexOf(a.role) - HOST_ORDER.indexOf(b.role) || a.fullName.localeCompare(b.fullName));
  const schedules = await AdvisorOfficeHours.find({ host: { $in: users.map((user) => user._id) } }).select("host officeLocation weeklyWindows").lean();
  const byHost = new Map(schedules.map((schedule) => [asId(schedule.host), schedule]));
  return users.filter((user) => byHost.has(asId(user._id)) && byHost.get(asId(user._id)).weeklyWindows.length > 0).map((user) => {
    const schedule = byHost.get(asId(user._id));
    return {
      id: user._id,
      fullName: user.fullName,
      role: user.role,
      ...(user.role === "Instructor" ? { teachingRole: user.teachingRole, courses: coursesOf.get(asId(user._id)) || [] } : {}),
      officeLocation: schedule.officeLocation,
      hasPublishedOfficeHours: schedule.weeklyWindows.length > 0,
    };
  });
}

async function assertStudentMayBookWith(student, hostId) {
  if (!STUDENT_ROLES.includes(student.role)) throw httpError(403, "Only students can book office-hour appointments.");
  const host = await getHost(hostId);
  let allowed = host.role === "Coordinator" || (student.role === "AdvisingStudent" && asId(student.assignedAdvisor) === asId(host._id));
  if (host.role === "Instructor") {
    allowed = (await InstructorService.instructorsOfStudent(student)).some((row) => asId(row.instructor._id) === asId(host._id));
  }
  if (!allowed) {
    throw httpError(403, "You can book only the Coordinator, an instructor who teaches you this term or, for an Advising Student, your assigned Advisor.");
  }
  return host;
}

async function getMine(user) {
  const query = STUDENT_ROLES.includes(user.role) ? { student: user._id } : { host: user._id };
  const rows = await Appointment.find(query)
    .populate("student", "fullName gucEmail role studentId")
    .populate("host", "fullName gucEmail role")
    .populate("history.actor", "fullName role")
    .sort({ startAt: -1 })
    .lean();
  return rows.map(serialize);
}

async function findMyAppointment(user, appointmentId, roles = STUDENT_ROLES) {
  if (!mongoose.isValidObjectId(appointmentId)) throw httpError(400, "Invalid appointment id.");
  if (roles.includes(user.role)) return Appointment.findOne({ _id: appointmentId, student: user._id });
  if (HOST_ORDER.includes(user.role)) return Appointment.findOne({ _id: appointmentId, host: user._id });
  throw httpError(403, "You are not allowed to access appointments.");
}

// One active appointment per host: refuse a second one with the same person (except the appointment being moved).
async function assertNoActiveWith(studentId, host, exceptId = null) {
  const query = { student: studentId, host: host._id, isActive: true };
  if (exceptId) query._id = { $ne: exceptId };
  const current = await Appointment.findOne(query).lean();
  if (!current) return;
  if (current.status === "Pending") {
    throw httpError(409, `You already have a pending request with ${host.fullName}. Reschedule or withdraw it instead of creating another one.`);
  }
  throw httpError(409, `You already have an appointment with ${host.fullName}. You can book them again after it is completed or cancelled.`);
}

// A student can't be in two meetings at once: refuse a time that overlaps another of their active appointments.
async function assertNoOverlap(studentId, slot, exceptId = null, byStudent = true) {
  const query = { student: studentId, isActive: true, startAt: { $lt: new Date(slot.endAt) }, endAt: { $gt: new Date(slot.startAt) } };
  if (exceptId) query._id = { $ne: exceptId };
  const other = await Appointment.findOne(query).populate("host", "fullName").lean();
  if (!other) return;
  const who = other.host?.fullName || "another host";
  throw httpError(
    409,
    byStudent
      ? `You already have an appointment with ${who} at that time. Pick another time.`
      : `The student already has an appointment with ${who} at that time. Pick another time.`
  );
}

async function requestAppointment(student, input) {
  const hostId = input?.hostId;
  const host = await assertStudentMayBookWith(student, hostId);
  const startAt = parseStartAt(input?.startAt);
  const note = cleanText(input?.note, "note", 1000);
  await closePastAppointments(new Date(), student._id);
  await assertNoActiveWith(student._id, host);

  const slot = await OfficeHoursService.findSlot(host._id, startAt.toISOString());
  await assertNoOverlap(student._id, slot);
  const appointmentId = new mongoose.Types.ObjectId();
  await OfficeHoursService.reserveSlot(host._id, slot.revision, {
    date: slot.date,
    startAt: new Date(slot.startAt),
    endAt: new Date(slot.endAt),
  }, appointmentId);

  let appointment;
  try {
    [appointment] = await Appointment.create([{
      _id: appointmentId,
      student: student._id,
      host: host._id,
      startAt: new Date(slot.startAt),
      endAt: new Date(slot.endAt),
      officeLocation: slot.officeLocation,
      note,
      status: "Pending",
      isActive: true,
      history: [event("Requested", null, "Pending", student._id, note)],
    }]);
  } catch (error) {
    await OfficeHoursService.releaseSlot(host._id, appointmentId);
    if (error?.code === 11000) throw httpError(409, `You already have an active appointment with ${host.fullName}.`);
    throw error;
  }
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const message = appointmentMessage(appointment, `${student.fullName} requested an office-hour appointment for`);
  await notifyPeople([student, host], NotificationService.TYPES.APPOINTMENT_REQUESTED, "Office-hour appointment requested", message, student._id);
  return serialize(appointment);
}

async function moveReservation(appointment, nextHost, nextSlot, action, actor, message = "") {
  const previous = {
    host: appointment.host,
    startAt: appointment.startAt,
    endAt: appointment.endAt,
    officeLocation: appointment.officeLocation,
  };
  const same = asId(previous.host) === asId(nextHost._id) && previous.startAt.getTime() === new Date(nextSlot.startAt).getTime();
  if (same) throw httpError(409, "Choose a different appointment time.");
  await assertNoOverlap(appointment.student, nextSlot, appointment._id, asId(actor) === asId(appointment.student));
  await OfficeHoursService.reserveSlot(nextHost._id, nextSlot.revision, {
    date: nextSlot.date,
    startAt: new Date(nextSlot.startAt),
    endAt: new Date(nextSlot.endAt),
  }, appointment._id);
  const oldHostId = previous.host;
  const oldHost = asId(oldHostId) === asId(nextHost._id)
    ? nextHost
    : await User.findById(oldHostId).select("fullName gucEmail role").lean();
  try {
    appointment.host = nextHost._id;
    appointment.startAt = new Date(nextSlot.startAt);
    appointment.endAt = new Date(nextSlot.endAt);
    appointment.officeLocation = nextSlot.officeLocation;
    appointment.history.push(event(action, appointment.status, appointment.status, actor, message));
    await appointment.save();
  } catch (error) {
    await OfficeHoursService.releaseSlot(nextHost._id, appointment._id, nextSlot.startAt);
    if (error?.code === 11000) throw httpError(409, `You already have an active appointment with ${nextHost.fullName}.`);
    throw error;
  }
  await OfficeHoursService.releaseSlot(oldHostId, appointment._id, previous.startAt);
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const rendered = appointmentMessage(appointment, "Your office-hour appointment is now scheduled for");
  if (action === "StudentRescheduledPendingRequest") {
    const pendingText = appointmentMessage(appointment, "Your office-hour appointment request is now pending for");
    await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_REQUESTED, "Pending office-hour request rescheduled", message || pendingText, actor);
    if (asId(oldHostId) !== asId(nextHost._id) && oldHost) {
      await notifyPeople(
        [oldHost],
        NotificationService.TYPES.APPOINTMENT_CANCELLED,
        "Pending office-hour request moved",
        `${appointment.student.fullName} moved their pending request to another host. The previous time was released.`
      );
    }
  } else {
    await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_RESCHEDULED, "Office-hour appointment rescheduled", message || rendered, actor);
  }
  return serialize(appointment);
}

async function reschedulePending(student, appointmentId, input) {
  const appointment = await findMyAppointment(student, appointmentId);
  if (!appointment) throw httpError(404, "Appointment request not found.");
  if (appointment.status !== "Pending") throw httpError(409, "Only a pending appointment request can be rescheduled by the student.");
  const hostId = input?.hostId || appointment.host;
  const host = await assertStudentMayBookWith(student, hostId);
  await assertNoActiveWith(student._id, host, appointment._id);
  const startAt = parseStartAt(input?.startAt);
  const slot = await OfficeHoursService.findSlot(host._id, startAt.toISOString());
  return moveReservation(appointment, host, slot, "StudentRescheduledPendingRequest", student._id);
}

async function withdrawPending(student, appointmentId, message = "") {
  const appointment = await findMyAppointment(student, appointmentId);
  if (!appointment) throw httpError(404, "Appointment request not found.");
  if (appointment.status !== "Pending") throw httpError(409, "Only a pending appointment request can be withdrawn directly.");
  const hostId = appointment.host;
  appointment.status = "Cancelled";
  appointment.isActive = false;
  appointment.history.push(event("StudentWithdrewPendingRequest", "Pending", "Cancelled", student._id, message));
  await appointment.save();
  await OfficeHoursService.releaseSlot(hostId, appointment._id);
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const text = message || appointmentMessage(appointment, `${student.fullName} withdrew the pending office-hour request for`);
  await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_CANCELLED, "Pending office-hour request withdrawn", text, student._id);
  return serialize(appointment);
}

async function decideBooking(hostUser, appointmentId, input) {
  const appointment = await findMyAppointment(hostUser, appointmentId, []);
  if (!appointment) throw httpError(404, "Appointment request not found.");
  if (appointment.status !== "Pending") throw httpError(409, "Only a pending request can be approved or rejected.");
  const decision = input?.decision;
  if (!["approve", "reject"].includes(decision)) throw httpError(400, "decision must be approve or reject.");
  if (decision === "approve" && appointment.startAt <= new Date()) {
    throw httpError(409, "This appointment time has already passed and cannot be approved.");
  }
  const message = cleanText(input?.message, "message", 1000) || (decision === "reject" ? DEFAULT_REJECTION_MESSAGE : "");
  appointment.status = decision === "approve" ? "Approved" : "Rejected";
  appointment.isActive = decision === "approve";
  appointment.cancellationMessage = decision === "reject" ? message : "";
  appointment.history.push(event(decision === "approve" ? "HostApproved" : "HostRejected", "Pending", appointment.status, hostUser._id, message));
  await appointment.save();
  if (decision === "reject") await OfficeHoursService.releaseSlot(hostUser._id, appointment._id);
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const text = decision === "approve"
    ? appointmentMessage(appointment, "Your office-hour appointment was approved for")
    : `${message} You may request another available time.`;
  await notifyPeople([appointment.student, appointment.host], decision === "approve" ? NotificationService.TYPES.APPOINTMENT_APPROVED : NotificationService.TYPES.APPOINTMENT_REJECTED,
    decision === "approve" ? "Office-hour appointment approved" : "Office-hour appointment not approved", text, hostUser._id);
  return serialize(appointment);
}

async function requestCancellation(student, appointmentId, input) {
  const appointment = await findMyAppointment(student, appointmentId);
  if (!appointment) throw httpError(404, "Appointment not found.");
  if (appointment.status !== "Approved") throw httpError(409, "A cancellation request can be sent only for an approved appointment.");
  assertNotOver(appointment);
  const message = cleanText(input?.message, "message", 1000);
  appointment.status = "CancellationRequested";
  appointment.history.push(event("StudentRequestedCancellation", "Approved", "CancellationRequested", student._id, message));
  await appointment.save(); // The host's slot remains held until the host decides.
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const text = message || appointmentMessage(appointment, `${student.fullName} requested cancellation of the appointment for`);
  await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_CANCELLATION_REQUESTED, "Appointment cancellation requested", text, student._id);
  return serialize(appointment);
}

async function decideCancellation(hostUser, appointmentId, input) {
  const appointment = await findMyAppointment(hostUser, appointmentId, []);
  if (!appointment) throw httpError(404, "Appointment not found.");
  if (appointment.status !== "CancellationRequested") throw httpError(409, "There is no pending cancellation request for this appointment.");
  const decision = input?.decision;
  if (!["approve", "reject"].includes(decision)) throw httpError(400, "decision must be approve or reject.");
  const message = cleanText(input?.message, "message", 1000);
  const nextStatus = decision === "approve" ? "Cancelled" : "Approved";
  appointment.status = nextStatus;
  appointment.isActive = decision !== "approve";
  appointment.cancellationMessage = decision === "approve" ? message : "";
  appointment.history.push(event(decision === "approve" ? "HostAcceptedCancellation" : "HostRefusedCancellation", "CancellationRequested", nextStatus, hostUser._id, message));
  await appointment.save();
  if (decision === "approve") await OfficeHoursService.releaseSlot(hostUser._id, appointment._id);
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const text = message || (decision === "approve" ? "Your appointment cancellation was accepted." : "Your host declined the cancellation request. The appointment remains confirmed.");
  await notifyPeople([appointment.student, appointment.host], decision === "approve" ? NotificationService.TYPES.APPOINTMENT_CANCELLED : NotificationService.TYPES.APPOINTMENT_CANCELLATION_DECISION,
    decision === "approve" ? "Appointment cancelled" : "Appointment remains confirmed", text, hostUser._id);
  return serialize(appointment);
}

async function cancelByHost(appointment, hostUser, message, action = "HostCancelled", notifyBothParties = false) {
  if (!ACTIVE_STATUSES.includes(appointment.status)) throw httpError(409, "This appointment is no longer active.");
  const fromStatus = appointment.status;
  appointment.status = "Cancelled";
  appointment.isActive = false;
  appointment.cancellationMessage = message;
  appointment.history.push(event(action, fromStatus, "Cancelled", hostUser._id, message));
  await appointment.save();
  await OfficeHoursService.releaseSlot(hostUser._id, appointment._id);
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_CANCELLED,
    "Office-hour appointment cancelled", message, notifyBothParties ? null : hostUser._id);
  return serialize(appointment);
}

async function cancelAppointmentByHost(hostUser, appointmentId, input) {
  const appointment = await findMyAppointment(hostUser, appointmentId, []);
  if (!appointment) throw httpError(404, "Appointment not found.");
  assertNotOver(appointment);
  const message = cleanText(input?.message, "message", 1000) || "The host cancelled this appointment. Please choose another available time.";
  return cancelByHost(appointment, hostUser, message);
}

async function rescheduleApprovedByHost(hostUser, appointmentId, input) {
  const appointment = await findMyAppointment(hostUser, appointmentId, []);
  if (!appointment) throw httpError(404, "Appointment not found.");
  if (appointment.status !== "Approved") throw httpError(409, "Only a confirmed appointment can be rescheduled by its host.");
  assertNotOver(appointment);
  const startAt = parseStartAt(input?.startAt);
  const slot = await OfficeHoursService.findSlot(hostUser._id, startAt.toISOString());
  const message = cleanText(input?.message, "message", 1000);
  return moveReservation(appointment, hostUser, slot, "HostRescheduledAfterAgreement", hostUser._id, message);
}

async function setOutcome(hostUser, appointmentId, outcome) {
  const appointment = await findMyAppointment(hostUser, appointmentId, []);
  if (!appointment) throw httpError(404, "Appointment not found.");
  // A cancellation request the host never answered is moot once the time has passed: closePastAppointments turns it
  // back into Approved within the hour, so it can be recorded straight away instead of waiting for that job.
  const ended = appointment.endAt <= new Date();
  const unansweredCancellation = appointment.status === "CancellationRequested" && ended;
  if (appointment.status !== "Approved" && !unansweredCancellation) throw httpError(409, "Only a confirmed appointment can be marked completed or no-show.");
  if (!["Completed", "NoShow"].includes(outcome)) throw httpError(400, "outcome must be Completed or NoShow.");
  if (!ended) throw httpError(409, "An appointment can be marked completed or no-show after its scheduled end time.");
  const fromStatus = appointment.status;
  appointment.status = outcome;
  appointment.isActive = false;
  appointment.history.push(event(outcome, fromStatus, outcome, hostUser._id));
  await appointment.save();
  await OfficeHoursService.releaseSlot(hostUser._id, appointment._id);
  await appointment.populate([
    { path: "student", select: "fullName gucEmail role studentId" },
    { path: "host", select: "fullName gucEmail role" },
  ]);
  const label = outcome === "Completed" ? "completed" : "marked as a no-show";
  await notifyPeople([appointment.student, appointment.host], NotificationService.TYPES.APPOINTMENT_OUTCOME,
    "Office-hour appointment updated", `Your office-hour appointment was ${label}.`, hostUser._id);
  return serialize(appointment);
}

async function blockHostDate(hostUser, date, customMessage) {
  const message = cleanText(customMessage, "message", 1000) || "The host is unavailable on this date. Please book another available day.";
  await OfficeHoursService.blockDate(hostUser._id, date);
  const start = OfficeHoursService.localDateTimeToUtc(date, "00:00");
  const dateParts = OfficeHoursService.dateKeyParts(date);
  const nextUtcDay = new Date(Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day + 1));
  const nextDate = nextUtcDay.toISOString().slice(0, 10);
  const next = OfficeHoursService.localDateTimeToUtc(nextDate, "00:00");
  const notBefore = start > new Date() ? start : new Date();
  const appointments = await Appointment.find({
    host: hostUser._id,
    status: { $in: ACTIVE_STATUSES },
    startAt: { $gte: notBefore, $lt: next },
  }).sort({ startAt: 1 });
  const cancelled = [];
  for (const appointment of appointments) {
    cancelled.push(await cancelByHost(appointment, hostUser, message, "HostBlockedDate", true));
  }
  return { officeHours: await OfficeHoursService.getMine(hostUser._id), cancelledAppointments: cancelled };
}

async function unblockHostDate(hostUser, date) {
  return OfficeHoursService.unblockDate(hostUser._id, date);
}

async function cancelFutureForHost(hostId, message) {
  const host = await User.findById(hostId).select("fullName gucEmail role").lean();
  if (!host) return 0;
  const now = new Date();
  const appointments = await Appointment.find({ host: hostId, status: { $in: ACTIVE_STATUSES }, startAt: { $gte: now } }).sort({ startAt: 1 });
  let cancelled = 0;
  for (const appointment of appointments) {
    const student = await User.findById(appointment.student).select("fullName gucEmail role studentId").lean();
    const fromStatus = appointment.status;
    const text = message;
    appointment.status = "Cancelled";
    appointment.isActive = false;
    appointment.cancellationMessage = text;
    appointment.history.push(event("AdvisorRemoved", fromStatus, "Cancelled", null, text));
    await appointment.save();
    await OfficeHoursService.releaseSlot(hostId, appointment._id);
    await notifyPeople([student, host], NotificationService.TYPES.APPOINTMENT_ADVISOR_CHANGED, "Advisor unavailable — please wait for reassignment", text);
    cancelled += 1;
  }
  return cancelled;
}

async function cancelFutureForStudentAndHost(studentId, hostId, message) {
  const host = await User.findById(hostId).select("fullName gucEmail role").lean();
  const student = await User.findById(studentId).select("fullName gucEmail role studentId").lean();
  const appointments = await Appointment.find({ student: studentId, host: hostId, status: { $in: ACTIVE_STATUSES }, startAt: { $gte: new Date() } }).sort({ startAt: 1 });
  for (const appointment of appointments) {
    const fromStatus = appointment.status;
    appointment.status = "Cancelled";
    appointment.isActive = false;
    appointment.cancellationMessage = message;
    appointment.history.push(event("AdvisorAssignmentChanged", fromStatus, "Cancelled", null, message));
    await appointment.save();
    await OfficeHoursService.releaseSlot(hostId, appointment._id);
    await notifyPeople([student, host], NotificationService.TYPES.APPOINTMENT_ADVISOR_CHANGED, "Advisor changed — please rebook", message);
  }
  return appointments.length;
}

async function notifyAdvisorReassigned(student, advisor) {
  const text = `The Coordinator assigned ${advisor.fullName} as your Advisor. You can book with them when they have published office hours, or book office hours with the Coordinator.`;
  await notifyPeople([student], NotificationService.TYPES.APPOINTMENT_ADVISOR_REASSIGNED, "Advisor assigned — office hours available", text);
}

async function updateOfficeLocationForHost(hostId, officeLocation) {
  const appointments = await Appointment.find({
    host: hostId,
    status: { $in: ACTIVE_STATUSES },
    startAt: { $gt: new Date() }, // only upcoming appointments: a meeting that already happened keeps its location
    officeLocation: { $ne: officeLocation },
  }).sort({ startAt: 1 });
  const host = await User.findById(hostId).select("fullName gucEmail role").lean();
  let updated = 0;
  for (const appointment of appointments) {
    const fromLocation = appointment.officeLocation;
    appointment.officeLocation = officeLocation;
    appointment.history.push(event("OfficeLocationUpdated", appointment.status, appointment.status, hostId, `${fromLocation} -> ${officeLocation}`));
    await appointment.save();
    const student = await User.findById(appointment.student).select("fullName gucEmail role studentId").lean();
    const text = `The office location for your appointment has changed to ${officeLocation}.`;
    await notifyPeople([student, host], NotificationService.TYPES.APPOINTMENT_RESCHEDULED, "Office-hour appointment location updated", text, hostId);
    updated += 1;
  }
  return updated;
}

module.exports = {
  ACTIVE_STATUSES,
  closePastAppointments,
  getEligibleHosts,
  getMine,
  requestAppointment,
  reschedulePending,
  withdrawPending,
  decideBooking,
  requestCancellation,
  decideCancellation,
  cancelAppointmentByHost,
  rescheduleApprovedByHost,
  setOutcome,
  blockHostDate,
  unblockHostDate,
  cancelFutureForHost,
  cancelFutureForStudentAndHost,
  notifyAdvisorReassigned,
  updateOfficeLocationForHost,
};
