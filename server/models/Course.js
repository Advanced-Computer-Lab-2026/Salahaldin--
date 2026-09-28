/**
 * models/Course.js
 *
 * Reusable course catalogue, independent of any term. Prerequisites
 * reference other `Course` documents.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 18-21, 128), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const courseSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("Course", courseSchema);
