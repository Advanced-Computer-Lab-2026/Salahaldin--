/**
 * Sends one reminder to the student and host when an approved appointment is
 * within 24 hours. ScheduledJobsService runs this hourly and at server start.
 */

const Appointment = require("../models/Appointment");
const NotificationService = require("./NotificationService");
const EmailService = require("./EmailService");
const OfficeHoursService = require("./OfficeHoursService");

const WINDOW_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 100;

function appointmentTime(date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: OfficeHoursService.TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function sendAppointmentReminders(now = new Date()) {
  const dueBy = new Date(now.getTime() + WINDOW_MS);
  const candidates = await Appointment.find({
    status: "Approved",
    reminderSentAt: null,
    startAt: { $gt: now, $lte: dueBy },
  }).sort({ startAt: 1 }).limit(BATCH_SIZE).select("_id").lean();

  let sent = 0;
  for (const candidate of candidates) {
    // Atomic claim: if two server instances run the job together, only one sends this reminder.
    const appointment = await Appointment.findOneAndUpdate(
      { _id: candidate._id, status: "Approved", reminderSentAt: null, startAt: { $gt: now, $lte: dueBy } },
      { $set: { reminderSentAt: now } },
      { returnDocument: "after" }
    ).populate([
      { path: "student", select: "fullName gucEmail" },
      { path: "host", select: "fullName gucEmail" },
    ]);
    if (!appointment) continue;
    const when = appointmentTime(appointment.startAt);
    const message = `Reminder: your office-hour appointment is scheduled for ${when} at ${appointment.officeLocation}.`;
    const recipients = [appointment.student, appointment.host].filter(Boolean);
    await Promise.all(recipients.flatMap((recipient) => [
      NotificationService.notify(recipient, NotificationService.TYPES.APPOINTMENT_REMINDER, message),
      EmailService.sendAppointmentEmail(recipient.gucEmail, "Office-hour appointment reminder", message),
    ]));
    sent += 1;
  }
  return sent;
}

module.exports = { sendAppointmentReminders };
