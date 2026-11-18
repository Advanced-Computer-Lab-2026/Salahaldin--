/** Shared pieces of the extra-hours workflow: models, eligibility, notifications and the transaction helper. */
const mongoose = require("mongoose");
const Request = require("../models/ExtraHoursRequest");
const Schedule = require("../models/AdvisingStudentSchedule");
const User = require("../models/User");
const Eligibility = require("./ExtraHoursEligibilityService");
const Notifications = require("./NotificationService");
const { httpError, requireObjectId } = require("./RequestReviewService");

// Runs `work(session)` in one MongoDB transaction (needs a replica set, as Atlas is) and returns its result.
async function transaction(work) {
  const session = await mongoose.startSession();
  try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; }
  finally { await session.endSession(); }
}

module.exports = { Request, Schedule, User, Eligibility, Notifications, httpError, requireObjectId, transaction };
