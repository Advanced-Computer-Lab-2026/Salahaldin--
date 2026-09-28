/**
 * models/CourseOffering.js
 *
 * A catalogue `Course` delivered in one specific `AcademicTerm`. Slots are
 * embedded, not their own collection (Decision 2).
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 22-27), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const courseOfferingSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("CourseOffering", courseOfferingSchema);
