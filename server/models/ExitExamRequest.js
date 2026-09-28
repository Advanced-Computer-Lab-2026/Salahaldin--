/**
 * models/ExitExamRequest.js
 *
 * Advisor request to replace one unplaceable failed course with an exit
 * exam.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 108-109, 115), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const exitExamRequestSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("ExitExamRequest", exitExamRequestSchema);
