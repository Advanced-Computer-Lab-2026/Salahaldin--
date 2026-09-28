/**
 * models/MandatoryCourseRemovalRequest.js
 *
 * Advisor asks to remove a mandatory course from a student's eligible list;
 * Coordinator decides.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 64-69), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const mandatoryCourseRemovalRequestSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("MandatoryCourseRemovalRequest", mandatoryCourseRemovalRequestSchema);
