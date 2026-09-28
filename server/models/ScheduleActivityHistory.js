/**
 * models/ScheduleActivityHistory.js
 *
 * Automatic, append-only audit log. Only written by
 * `AdvisingStudentSchedule` process/reopen actions. `scheduleVersion` is a
 * snapshot of the number, not the schedule's contents. Requirements: req
 * 123-126.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const scheduleActivityHistorySchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: ["Processed", "Reopened"], required: true },
    scheduleVersion: Number,
    performedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reopeningReason: String, // only set when action === "Reopened"
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ScheduleActivityHistory", scheduleActivityHistorySchema);
