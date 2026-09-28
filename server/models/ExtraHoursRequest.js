/**
 * models/ExtraHoursRequest.js
 *
 * The ask for extra credit hours + eligibility. `itemizedCost` snapshotted
 * at approval. Two separate status fields (matches req 84's listed columns).
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 83-88, 95-96), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const extraHoursRequestSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("ExtraHoursRequest", extraHoursRequestSchema);
