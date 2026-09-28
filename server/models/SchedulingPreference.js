/**
 * models/SchedulingPreference.js
 *
 * One document per student per term, upserted on resubmission. Priority =
 * array order, not a rank field.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 57-58), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const schedulingPreferenceSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("SchedulingPreference", schedulingPreferenceSchema);
