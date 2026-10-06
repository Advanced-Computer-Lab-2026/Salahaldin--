/**
 * models/SchedulingPreference.js
 *
 * One document per student per term, upserted on resubmission. Priority =
 * array order, not a rank field. Requirements: req 57-58.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const schedulingPreferenceSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    // Priority is the order within each array — there is no rank field.
    preferredDays: [String],
    avoidedDays: [String],
    preferredTimeRanges: [{ start: String, end: String }],
    avoidedTimeRanges: [{ start: String, end: String }],
    preferredGroups: [Number],
    desiredDaysOff: Number,
    note: String,
  },
  { timestamps: true }
);

// Req 57: repeated or concurrent submissions must never create a second record.
schedulingPreferenceSchema.index({ student: 1, academicTerm: 1 }, { unique: true });

module.exports = mongoose.model("SchedulingPreference", schedulingPreferenceSchema);
