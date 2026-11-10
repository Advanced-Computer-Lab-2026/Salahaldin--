/**
 * services/ProbationWarningService.js
 *
 * Req 118: emails an Advising Student after their second consecutive semester on
 * probation. ScheduledJobsService runs this every hour. probationWarningSentAt
 * is set only once the email really went out, so an unsent warning is retried on
 * the next run and a sent one is never repeated.
 *
 * consecutiveProbationSemesters comes from the existing student data: no
 * requirement updates it. It can therefore be out of date, so a student must
 * also be on probation now, by the same rule as the credit-hour allowance.
 */

const User = require("../models/User");
const EmailService = require("./EmailService");
const { isOnProbation } = require("./CreditHoursService");

const WARNING_AFTER_SEMESTERS = 2;

async function sendProbationWarnings() {
  const students = await User.find({
    role: "AdvisingStudent",
    isActive: true,
    consecutiveProbationSemesters: { $gte: WARNING_AFTER_SEMESTERS },
    probationWarningSentAt: null,
  })
    .select("fullName gucEmail gpa academicStanding")
    .lean();

  for (const student of students.filter(isOnProbation)) {
    const sent = await EmailService.sendProbationWarningEmail(student.gucEmail, student.fullName);
    if (sent) await User.updateOne({ _id: student._id }, { $set: { probationWarningSentAt: new Date() } });
  }
}

module.exports = {
  sendProbationWarnings,
};
