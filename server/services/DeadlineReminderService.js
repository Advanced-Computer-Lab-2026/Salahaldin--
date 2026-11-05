/**
 * services/DeadlineReminderService.js
 *
 * Req 121: reminds Advisors and Coordinators before the advising deadline about
 * assigned schedules that remain open. ScheduledJobsService runs this every
 * hour, so it must be safe to run again: anyone reminded in the last 24 hours is
 * skipped, which makes it one reminder a day per person.
 *
 * Every assigned Advising Student counts unless their schedule for the term is
 * Processed, so a student whose schedule was never started counts as open.
 */

const AcademicTerm = require("../models/AcademicTerm");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const Notification = require("../models/Notification");
const User = require("../models/User");
const NotificationService = require("./NotificationService");

const REMINDER_DAYS = 7; // the Requirements sheet leaves this open: remind daily in the last week
const DAY_MS = 24 * 60 * 60 * 1000;

const cairoDateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });

// The nearest term whose advising deadline is today or within REMINDER_DAYS. Terms store a deadline as
// midnight UTC of that calendar date, and the deadline stays open through the end of that date in Cairo.
function findUpcomingTerm(now) {
  const today = new Date(cairoDateFormatter.format(now));
  const lastDay = new Date(today.getTime() + REMINDER_DAYS * DAY_MS);
  return AcademicTerm.findOne({ advisingDeadline: { $gte: today, $lte: lastDay } })
    .sort({ advisingDeadline: 1 })
    .lean();
}

async function findOpenStudents(term) {
  const processed = await AdvisingStudentSchedule.distinct("student", { academicTerm: term._id, status: "Processed" });
  return User.find({
    role: "AdvisingStudent",
    isActive: true,
    assignedAdvisor: { $ne: null },
    _id: { $nin: processed },
  })
    .select("fullName assignedAdvisor")
    .sort({ fullName: 1 })
    .lean();
}

async function sendDeadlineReminders(now = new Date()) {
  const term = await findUpcomingTerm(now);
  if (!term) return;
  const students = await findOpenStudents(term);
  if (students.length === 0) return;

  const reminded = await Notification.distinct("recipient", {
    type: NotificationService.TYPES.DEADLINE_REMINDER,
    createdAt: { $gt: new Date(now.getTime() - DAY_MS) },
  });
  const remindedIds = new Set(reminded.map(String));

  const namesByAdvisor = new Map();
  for (const student of students) {
    const advisorId = String(student.assignedAdvisor);
    if (remindedIds.has(advisorId)) continue;
    if (!namesByAdvisor.has(advisorId)) namesByAdvisor.set(advisorId, []);
    namesByAdvisor.get(advisorId).push(student.fullName);
  }
  for (const [advisorId, names] of namesByAdvisor) {
    await NotificationService.notifyAdvisorDeadlineReminder(advisorId, term.advisingDeadline, names);
  }

  const coordinators = await User.find({ role: "Coordinator", isActive: true, _id: { $nin: reminded } }).select("_id").lean();
  await NotificationService.notifyCoordinatorsDeadlineReminder(coordinators, term.advisingDeadline, students.length);
}

module.exports = {
  sendDeadlineReminders,
};
