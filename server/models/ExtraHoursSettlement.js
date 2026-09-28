/**
 * models/ExtraHoursSettlement.js
 *
 * One row per payment attempt on an `ExtraHoursRequest` — kept separate so a
 * retried payment doesn't erase the earlier failed attempt.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 90-94, 97-102), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const extraHoursSettlementSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("ExtraHoursSettlement", extraHoursSettlementSchema);
