/**
 * models/GraduationPlan.js
 *
 * Advisor-authored plan assigning every remaining course to a future term.
 * `status` has no persisted "Rejected" value — rejection resets straight to
 * Draft (the one exception to the usual Pending/Approved/Rejected
 * convention).
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 103-107, 110-114), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const graduationPlanSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("GraduationPlan", graduationPlanSchema);
