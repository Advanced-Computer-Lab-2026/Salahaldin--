/**
 * services/NotificationService.js
 *
 * Single entry point for creating Notification documents, used by the req
 * 117-121 triggers. Controllers call the function for their event (e.g.
 * notifyRefund), which renders the message and calls notify() or notifyMany(),
 * so no controller writes to the Notification model directly.
 *
 * Nothing here throws: like EmailService, a failed notification is logged and
 * the action that triggered it (e.g. assigning an advisor) still succeeds.
 *
 * Req 121 (reminders before the advising deadline) is time-based, so
 * DeadlineReminderService calls those triggers instead of a controller.
 */

const Notification = require("../models/Notification");
const User = require("../models/User");

// The stored `type` of each trigger event. The Alerts page reads these names in
// client/src/utils/notificationTypes.js, so add a new type there as well.
const TYPES = Object.freeze({
  // Normal students (req 117)
  SWAP_REQUEST_AVAILABLE: "SwapRequestAvailable",
  SWAP_COMPLETED: "SwapCompleted",
  SWAP_EXPIRED: "SwapExpired",
  SWAP_WITHDRAWN: "SwapWithdrawn",

  // Students (Sprint 3: friends)
  FRIEND_REQUEST_RECEIVED: "FriendRequestReceived",
  FRIEND_REQUEST_ACCEPTED: "FriendRequestAccepted",

  // Sprint 3: Advisor/Coordinator office-hour appointments.
  APPOINTMENT_REQUESTED: "AppointmentRequested",
  APPOINTMENT_APPROVED: "AppointmentApproved",
  APPOINTMENT_REJECTED: "AppointmentRejected",
  APPOINTMENT_CANCELLED: "AppointmentCancelled",
  APPOINTMENT_CANCELLATION_REQUESTED: "AppointmentCancellationRequested",
  APPOINTMENT_CANCELLATION_DECISION: "AppointmentCancellationDecision",
  APPOINTMENT_RESCHEDULED: "AppointmentRescheduled",
  APPOINTMENT_OUTCOME: "AppointmentOutcome",
  APPOINTMENT_REMINDER: "AppointmentReminder",
  APPOINTMENT_ADVISOR_CHANGED: "AppointmentAdvisorChanged",
  APPOINTMENT_ADVISOR_REASSIGNED: "AppointmentAdvisorReassigned",

  // Advising students (req 117)
  SCHEDULE_READY_FOR_REVIEW: "ScheduleReadyForReview",
  SCHEDULE_PROCESSED: "ScheduleProcessed",
  SCHEDULE_REOPENED: "ScheduleReopened",
  SLOT_CHANGE_DECISION: "SlotChangeDecision",
  EXTRA_HOURS_DECISION: "ExtraHoursDecision",
  PAYMENT_RECEIVED: "PaymentReceived",
  PAYMENT_FAILED: "PaymentFailed",
  DEFERRED_CHARGE: "DeferredCharge",
  DEFERRED_CHARGE_CANCELLED: "DeferredChargeCancelled", // req 102: an unpaid deferred charge was taken off the installment
  REFUND: "Refund",
  GRADUATION_PLAN_DECISION: "GraduationPlanDecision",
  EXIT_EXAM_DECISION: "ExitExamDecision",

  // Advisors (req 119)
  ADVISOR_ASSIGNED: "AdvisorAssigned",
  SLOT_CHANGE_SUBMITTED: "SlotChangeSubmitted",
  SLOT_CHANGE_WITHDRAWN: "SlotChangeWithdrawn",
  EXTRA_HOURS_REQUEST_REJECTED: "ExtraHoursRequestRejected", // req 87: the Coordinator rejected the Advisor's request
  EXIT_EXAM_REQUEST_DECIDED: "ExitExamRequestDecided", // req 109: the Coordinator approved or rejected the Advisor's exit-exam request

  // Coordinators (req 120)
  GRADUATION_PLAN_SUBMITTED: "GraduationPlanSubmitted",
  EXIT_EXAM_ACTION_REQUIRED: "ExitExamActionRequired",
  MANDATORY_REMOVAL_ACTION_REQUIRED: "MandatoryRemovalActionRequired",
  EXTRA_HOURS_ACTION_REQUIRED: "ExtraHoursActionRequired",
  FINANCIAL_REVERSAL_ACTION_REQUIRED: "FinancialReversalActionRequired",

  // Advisors and Coordinators (req 121)
  DEADLINE_REMINDER: "DeadlineReminder",

  // Students (Sprint 3: exam timetabling)
  EXAM_TIMETABLE_PUBLISHED: "ExamTimetablePublished",
  EXAM_MOVED: "ExamMoved",
  SECOND_CHANCE_ADDED: "SecondChanceAdded",
  SECOND_CHANCE_REMOVED: "SecondChanceRemoved",
});

// Sends one notification. `recipient` is a User or a User id. Returns the saved
// Notification, or null if it could not be saved.
async function notify(recipient, type, message) {
  try {
    return await Notification.create({ recipient, type, message });
  } catch (error) {
    console.error(`Failed to create ${type} notification:`, error);
    return null;
  }
}

// Sends the same notification to several users, once each. Returns the saved
// Notifications, or an empty list if they could not be saved.
async function notifyMany(recipients, type, message) {
  const ids = recipients.filter(Boolean).map((recipient) => String(recipient._id ?? recipient));
  const uniqueIds = [...new Set(ids)];
  try {
    return await Notification.insertMany(uniqueIds.map((recipient) => ({ recipient, type, message })));
  } catch (error) {
    console.error(`Failed to create ${type} notifications:`, error);
    return [];
  }
}

// Requests that need action go to every active Coordinator.
async function notifyCoordinators(type, message) {
  try {
    const coordinators = await User.find({ role: "Coordinator", isActive: true }).select("_id").lean();
    return await notifyMany(coordinators, type, message);
  } catch (error) {
    console.error(`Failed to find the coordinators for a ${type} notification:`, error);
    return [];
  }
}

const termLabel = (term) => `${term.season} ${term.year}`;

// --- Req 117: Normal Students, group-based swaps ---

function notifySwapRequestAvailable(student) {
  return notify(student, TYPES.SWAP_REQUEST_AVAILABLE, "A whole-schedule swap request matching your group is open.");
}

function notifySwapCompleted(student, groupNumber) {
  return notify(student, TYPES.SWAP_COMPLETED, `Your swap is complete. You are now in group ${groupNumber}.`);
}

function notifySwapExpired(student) {
  return notify(student, TYPES.SWAP_EXPIRED, "Your swap request expired without a match.");
}

function notifySwapWithdrawn(student) {
  return notify(student, TYPES.SWAP_WITHDRAWN, "Your swap request was withdrawn.");
}

// --- Sprint 3: friends between students. A decline, a cancelled request and a removed friend send nothing.

function notifyFriendRequestReceived(recipient, requesterName) {
  return notify(recipient, TYPES.FRIEND_REQUEST_RECEIVED, `${requesterName} sent you a friend request.`);
}

function notifyFriendRequestAccepted(requester, recipientName) {
  return notify(requester, TYPES.FRIEND_REQUEST_ACCEPTED, `${recipientName} accepted your friend request.`);
}

// --- Req 117: Advising Students ---

function notifyScheduleReadyForReview(student, term) {
  return notify(student, TYPES.SCHEDULE_READY_FOR_REVIEW, `Your ${termLabel(term)} schedule is ready for your review.`);
}

function notifyScheduleProcessed(student, term) {
  return notify(student, TYPES.SCHEDULE_PROCESSED, `Your ${termLabel(term)} schedule was processed. You can now download it.`);
}

function notifyScheduleReopened(student, reason) {
  return notify(student, TYPES.SCHEDULE_REOPENED, `Your schedule was reopened: ${reason}`);
}

function notifySlotChangeDecision(student, courseCode, approved) {
  const decision = approved ? "approved" : "rejected";
  return notify(student, TYPES.SLOT_CHANGE_DECISION, `Your slot-change request for ${courseCode} was ${decision}.`);
}

function notifyExtraHoursDecision(student, approved, amount) {
  const message = approved
    ? `Your extra-hours request was approved (EGP ${amount}). Choose how to pay.`
    : "Your extra-hours request was rejected.";
  return notify(student, TYPES.EXTRA_HOURS_DECISION, message);
}

function notifyPaymentReceived(student, amount) {
  return notify(student, TYPES.PAYMENT_RECEIVED, `Payment of EGP ${amount} received.`);
}

function notifyPaymentFailed(student) {
  return notify(student, TYPES.PAYMENT_FAILED, "Your payment did not go through. You can try again.");
}

// "Spring 2027 installment" or "Spring 2027" both read as "your Spring 2027 installment"; no label: "your next installment".
const installmentText = (label) => {
  if (!label) return "your next installment";
  return /installment/i.test(label) ? `your ${label}` : `your ${label} installment`;
};

function notifyDeferredCharge(student, amount, installmentLabel) {
  return notify(student, TYPES.DEFERRED_CHARGE, `EGP ${amount} was added to ${installmentText(installmentLabel)}.`);
}

// Req 102: an unpaid deferred charge was cancelled, so it no longer goes on the installment (nothing to refund). Its own
// type, so the Alerts page can tell it from a new charge without reading the message.
function notifyDeferredChargeCancelled(student, amount, installmentLabel) {
  return notify(student, TYPES.DEFERRED_CHARGE_CANCELLED, `EGP ${amount} was removed from ${installmentText(installmentLabel)}.`);
}

function notifyRefund(student, amount) {
  return notify(student, TYPES.REFUND, `EGP ${amount} was refunded to your wallet.`);
}

function notifyGraduationPlanDecision(student, accepted) {
  const decision = accepted ? "accepted" : "rejected";
  return notify(student, TYPES.GRADUATION_PLAN_DECISION, `Your graduation plan was ${decision}.`);
}

function notifyExitExamDecision(student, courseCode, approved) {
  const decision = approved ? "approved" : "rejected";
  return notify(student, TYPES.EXIT_EXAM_DECISION, `Your exit-exam request for ${courseCode} was ${decision}.`);
}

// --- Req 119: Advisors ---

// req 109: the Advisor who sent an exit-exam request learns the Coordinator's decision, with the note.
function notifyExitExamRequestDecided(advisor, studentName, courseCode, approved, note) {
  const decision = approved ? "approved" : "rejected";
  const tail = note ? `: ${note}` : ".";
  return notify(advisor, TYPES.EXIT_EXAM_REQUEST_DECIDED, `Your exit-exam request for ${studentName} (${courseCode}) was ${decision}${tail}`);
}

function notifyAdvisorAssigned(advisor, studentName) {
  return notify(advisor, TYPES.ADVISOR_ASSIGNED, `${studentName} is now one of your advising students.`);
}

// `student` needs fullName and assignedAdvisor. A student with no Advisor yet has nobody to tell.
async function notifySlotChangeSubmitted(student, courseCode, slotType) {
  if (!student.assignedAdvisor) return null;
  const message = `${student.fullName} submitted a slot-change request for ${courseCode} (${slotType.toLowerCase()}).`;
  return notify(student.assignedAdvisor, TYPES.SLOT_CHANGE_SUBMITTED, message);
}

// `student` needs fullName and assignedAdvisor. A student with no Advisor yet has nobody to tell.
async function notifySlotChangeWithdrawn(student, courseCode, slotType) {
  if (!student.assignedAdvisor) return null;
  const message = `${student.fullName} withdrew a slot-change request for ${courseCode} (${slotType.toLowerCase()}).`;
  return notify(student.assignedAdvisor, TYPES.SLOT_CHANGE_WITHDRAWN, message);
}

// req 87: the Advisor who sent an extra-hours request learns it was rejected, with the Coordinator's note.
function notifyExtraHoursRequestRejected(advisor, studentName, note) {
  return notify(advisor, TYPES.EXTRA_HOURS_REQUEST_REJECTED, `Your extra-hours request for ${studentName} was rejected: ${note}`);
}

// --- Req 120: Coordinators ---

function notifyGraduationPlanSubmitted(advisorName, studentName) {
  return notifyCoordinators(TYPES.GRADUATION_PLAN_SUBMITTED, `${advisorName} submitted a graduation plan for ${studentName}.`);
}

function notifyExitExamActionRequired(studentName, courseCode) {
  return notifyCoordinators(TYPES.EXIT_EXAM_ACTION_REQUIRED, `An exit-exam request for ${studentName} (${courseCode}) needs your decision.`);
}

function notifyMandatoryRemovalActionRequired(studentName, courseCode) {
  return notifyCoordinators(
    TYPES.MANDATORY_REMOVAL_ACTION_REQUIRED,
    `A mandatory-course removal request for ${studentName} (${courseCode}) needs your decision.`
  );
}

function notifyExtraHoursActionRequired(studentName) {
  return notifyCoordinators(TYPES.EXTRA_HOURS_ACTION_REQUIRED, `An extra-hours request for ${studentName} needs your decision.`);
}

// FinancialReversalAlertService calls it when a course of a paid or deferred extra-hours request leaves the
// student's draft, so the Coordinator can refund or cancel the charge (req 102).
// e.g. "A financial reversal for Hassan Wael needs your action: PHYSP 301 left their draft schedule, but its extra
// hours are still paid (EGP 1000)."
function notifyFinancialReversalActionRequired(studentName, { courseCodes = [], settlementStatus, amount } = {}) {
  const what = courseCodes.length ? `: ${courseCodes.join(", ")} left their draft schedule, but ${courseCodes.length === 1 ? "its" : "their"} extra hours are still ${settlementStatus === "Paid" ? "paid" : "deferred to the next installment"}` : "";
  const money = Number.isFinite(amount) ? ` (EGP ${amount})` : "";
  return notifyCoordinators(TYPES.FINANCIAL_REVERSAL_ACTION_REQUIRED, `A financial reversal for ${studentName} needs your action${what}${what ? money : ""}.`);
}

// --- Req 121: Advisors and Coordinators ---

// "20 Dec 2026". Deadlines are stored as midnight UTC of that calendar date.
const deadlineLabel = (deadline) =>
  new Date(deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function notifyAdvisorDeadlineReminder(advisor, deadline, studentNames) {
  const shown = studentNames.slice(0, 3).join(", ");
  const others = studentNames.length - 3;
  const more = others > 0 ? ` and ${others} more` : "";
  const message = `The advising deadline is ${deadlineLabel(deadline)}. Schedules still open: ${shown}${more}.`;
  return notify(advisor, TYPES.DEADLINE_REMINDER, message);
}

function notifyCoordinatorsDeadlineReminder(coordinators, deadline, openCount) {
  const message = `The advising deadline is ${deadlineLabel(deadline)}. Assigned schedules still open: ${openCount}.`;
  return notifyMany(coordinators, TYPES.DEADLINE_REMINDER, message);
}

// --- Sprint 3: exam timetabling (students) ---

// Every student with an exam (or a second-chance sitting) in the period, once each, when it is published.
// e.g. "Your Winter 2026 final exam timetable is published." / "Your Winter 2026 final exam timetable was updated (V3)."
function notifyExamTimetablePublished(students, term, kind, revision, updated) {
  const what = `Your ${termLabel(term)} ${String(kind).toLowerCase()} exam timetable`;
  return notifyMany(students, TYPES.EXAM_TIMETABLE_PUBLISHED, updated ? `${what} was updated (V${revision}). Check your exams again.` : `${what} is published.`);
}

// A Coordinator moved an exam of a published timetable: its students, once each. `from` is null when it had no place.
// e.g. "CSEN 703 final exam moved from Sunday 17 Jan 2027, 11:00 to Monday 18 Jan 2027, 14:30."
function notifyExamMoved(students, { courseCode, examLabel, from, to }) {
  const message = from ? `${courseCode} ${examLabel} moved from ${from} to ${to}.` : `${courseCode} ${examLabel} is now on ${to}.`;
  return notifyMany(students, TYPES.EXAM_MOVED, message);
}

// The same move, told to the students on that exam's second-chance list: their sitting moves with it.
function notifySecondChanceMoved(students, { courseCode, to }) {
  return notifyMany(students, TYPES.EXAM_MOVED, `Your ${courseCode} second-chance midterm moved with the final: it is now on ${to}.`);
}

// A student was put on a second-chance list of a published timetable. `when` is null while the final has no place.
function notifySecondChanceAdded(student, courseCode, when, rooms = []) {
  const where = rooms.length ? ` in ${rooms.join(", ")}` : "";
  const message = when ? `You sit the ${courseCode} second-chance midterm on ${when}${where}.` : `You are on the ${courseCode} second-chance midterm list; its date will be announced.`;
  return notify(student, TYPES.SECOND_CHANCE_ADDED, message);
}

function notifySecondChanceRemoved(student, courseCode) {
  return notify(student, TYPES.SECOND_CHANCE_REMOVED, `You were taken off the ${courseCode} second-chance midterm list.`);
}

module.exports = {
  TYPES,
  notify,
  notifyMany,
  notifySwapRequestAvailable,
  notifySwapCompleted,
  notifySwapExpired,
  notifySwapWithdrawn,
  notifyFriendRequestReceived,
  notifyFriendRequestAccepted,
  notifyScheduleReadyForReview,
  notifyScheduleProcessed,
  notifyScheduleReopened,
  notifySlotChangeDecision,
  notifyExtraHoursDecision,
  notifyPaymentReceived,
  notifyPaymentFailed,
  notifyDeferredCharge,
  notifyDeferredChargeCancelled,
  notifyRefund,
  notifyGraduationPlanDecision,
  notifyExitExamDecision,
  notifyExitExamRequestDecided,
  notifyAdvisorAssigned,
  notifySlotChangeSubmitted,
  notifySlotChangeWithdrawn,
  notifyExtraHoursRequestRejected,
  notifyGraduationPlanSubmitted,
  notifyExitExamActionRequired,
  notifyMandatoryRemovalActionRequired,
  notifyExtraHoursActionRequired,
  notifyFinancialReversalActionRequired,
  notifyAdvisorDeadlineReminder,
  notifyCoordinatorsDeadlineReminder,
  notifyExamTimetablePublished,
  notifyExamMoved,
  notifySecondChanceMoved,
  notifySecondChanceAdded,
  notifySecondChanceRemoved,
};
