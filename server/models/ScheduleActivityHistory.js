/**
 * models/ScheduleActivityHistory.js
 *
 * Automatic, append-only audit log. Only written by
 * `AdvisingStudentSchedule` process/reopen actions. `scheduleVersion` is a
 * snapshot of the number, not the schedule's contents.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 123-126), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const scheduleActivityHistorySchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("ScheduleActivityHistory", scheduleActivityHistorySchema);
