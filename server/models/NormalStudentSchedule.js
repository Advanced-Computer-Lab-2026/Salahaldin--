/**
 * models/NormalStudentSchedule.js
 *
 * A Normal Student's actual schedule for a term — snapshotted from a
 * `StandardScheduleTemplate` at assignment time.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 30-34), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const normalStudentScheduleSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("NormalStudentSchedule", normalStudentScheduleSchema);
