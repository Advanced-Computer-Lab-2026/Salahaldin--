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
    // added — req 116: when the access token stops being valid (Google's expiry_date), so a refresh is only asked for when needed
    accessTokenExpiresAt: Date,
    // added — req 116: what the last sync created, so syncing again replaces those events instead of duplicating them
    syncedTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm" },
    syncedEventIds: { type: [String], default: [] }, // ids of the Google events we created (primary calendar)
    lastSyncedAt: Date,
    // added — exam timetabling (step 7): what the last exam sync of each published exam period created, so syncing that
    // period again replaces its events (and only its), and a disconnect removes them too
    syncedExamEvents: {
      type: [
        {
          _id: false,
          examPeriod: { type: Schema.Types.ObjectId, ref: "ExamPeriod", required: true },
          eventIds: { type: [String], default: [] }, // ids of the Google events we created (primary calendar)
          revision: Number, // the timetable version synced, so the page can say when it is out of date
          syncedAt: Date,
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

// added — req 116: one connected calendar per student
calendarIntegrationSchema.index({ student: 1 }, { unique: true });

module.exports = mongoose.model("CalendarIntegration", calendarIntegrationSchema);
