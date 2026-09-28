/**
 * models/AcademicTerm.js
 *
 * One document per Winter/Spring/Summer term. Its deadlines gate advising
 * and normal-student swap features.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 16-17), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const academicTermSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("AcademicTerm", academicTermSchema);
