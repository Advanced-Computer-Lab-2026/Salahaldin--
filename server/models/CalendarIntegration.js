/**
 * models/CalendarIntegration.js
 *
 * OAuth tokens for a student's connected calendar. Google only (Decision 6).
 * Tokens must be encrypted at rest before shipping. Requirements: req 116.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const calendarIntegrationSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    provider: { type: String, enum: ["Google"], default: "Google" },
    accessToken: String, // TODO: encrypt at rest before shipping
    refreshToken: String, // TODO: encrypt at rest before shipping
    connectedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("CalendarIntegration", calendarIntegrationSchema);
