/**
 * services/NotificationService.js
 *
 * Single entry point for creating Notification documents, used by the req
 * 117-121 triggers. Controllers call notify() or notifyMany() with a type from
 * TYPES and a message that is already rendered, so no controller writes to the
 * Notification model directly.
 *
 * Neither function throws: like EmailService, a failed notification is logged
 * and the action that triggered it (e.g. assigning an advisor) still succeeds.
 *
 * Req 121 (reminders before the advising deadline) is time-based, and nothing
 * in the skeleton runs on a schedule yet, so that trigger still needs something
 * to call it.
 */

const Notification = require("../models/Notification");

// The stored `type` of each trigger event. The Alerts page reads these names in
// client/src/utils/notificationTypes.js, so add a new type there as well.
const TYPES = Object.freeze({
  // Normal students (req 117)
  SWAP_REQUEST_AVAILABLE: "SwapRequestAvailable",
  SWAP_COMPLETED: "SwapCompleted",
  SWAP_EXPIRED: "SwapExpired",
  SWAP_WITHDRAWN: "SwapWithdrawn",

  // Advising students (req 117)
  SCHEDULE_READY_FOR_REVIEW: "ScheduleReadyForReview",
  SCHEDULE_PROCESSED: "ScheduleProcessed",
  SCHEDULE_REOPENED: "ScheduleReopened",
  SLOT_CHANGE_DECISION: "SlotChangeDecision",
  EXTRA_HOURS_DECISION: "ExtraHoursDecision",
  PAYMENT_RECEIVED: "PaymentReceived",
  PAYMENT_FAILED: "PaymentFailed",
  DEFERRED_CHARGE: "DeferredCharge",
  REFUND: "Refund",
  GRADUATION_PLAN_DECISION: "GraduationPlanDecision",
  EXIT_EXAM_DECISION: "ExitExamDecision",

  // Advisors (req 119)
  ADVISOR_ASSIGNED: "AdvisorAssigned",
  SLOT_CHANGE_SUBMITTED: "SlotChangeSubmitted",
  SLOT_CHANGE_WITHDRAWN: "SlotChangeWithdrawn",

  // Coordinators (req 120)
  GRADUATION_PLAN_SUBMITTED: "GraduationPlanSubmitted",
  EXIT_EXAM_ACTION_REQUIRED: "ExitExamActionRequired",
  MANDATORY_REMOVAL_ACTION_REQUIRED: "MandatoryRemovalActionRequired",
  EXTRA_HOURS_ACTION_REQUIRED: "ExtraHoursActionRequired",
  FINANCIAL_REVERSAL_ACTION_REQUIRED: "FinancialReversalActionRequired",

  // Advisors and Coordinators (req 121)
  DEADLINE_REMINDER: "DeadlineReminder",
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

module.exports = {
  TYPES,
  notify,
  notifyMany,
};
