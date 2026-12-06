/**
 * services/ScheduledJobsService.js
 *
 * Runs the time-based work that no request triggers. server.js starts this once
 * after connecting to MongoDB. Jobs run at startup and then every hour, so each
 * job must be safe to run again.
 */

const { sendDeadlineReminders } = require("./DeadlineReminderService");
const { sendProbationWarnings } = require("./ProbationWarningService");
const { expireOverdue } = require("./SwapRequestService");
const { sendAppointmentReminders } = require("./AppointmentReminderService");
const AppointmentService = require("./AppointmentService");

const RUN_EVERY_MS = 60 * 60 * 1000;

const JOBS = [
  { name: "deadline reminders", run: sendDeadlineReminders }, // req 121
  { name: "probation warnings", run: sendProbationWarnings }, // req 118
  { name: "swap request expiry", run: () => expireOverdue() }, // req 38: Open swap requests past their deadline -> Expired
  { name: "office-hour appointment reminders", run: sendAppointmentReminders }, // Sprint 3: send once about 24h before
  { name: "office-hour appointment cleanup", run: AppointmentService.closePastAppointments },
];

// A failed job is logged and tried again on the next run, and never stops the server or the other jobs.
async function runJobs() {
  for (const job of JOBS) {
    try {
      await job.run();
    } catch (error) {
      console.error(`Scheduled job failed (${job.name}):`, error);
    }
  }
}

// Returns the timer, so server.js can stop it on shutdown.
function startScheduledJobs() {
  runJobs();
  return setInterval(runJobs, RUN_EVERY_MS);
}

module.exports = {
  startScheduledJobs,
};
