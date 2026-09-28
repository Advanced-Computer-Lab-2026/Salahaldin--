/**
 * models/CalendarIntegration.js
 *
 * OAuth tokens for a student's connected calendar. Google only (Decision 6).
 * Tokens must be encrypted at rest before shipping.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 116), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const calendarIntegrationSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("CalendarIntegration", calendarIntegrationSchema);
