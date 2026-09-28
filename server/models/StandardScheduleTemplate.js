/**
 * models/StandardScheduleTemplate.js
 *
 * Coordinator-authored "recipe" Normal Students get assigned to, by major +
 * semester + group.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 28-30), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const standardScheduleTemplateSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("StandardScheduleTemplate", standardScheduleTemplateSchema);
