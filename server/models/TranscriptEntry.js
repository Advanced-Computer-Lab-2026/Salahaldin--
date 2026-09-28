/**
 * models/TranscriptEntry.js
 *
 * The only thing actually stored for academic history — completed courses
 * with grades. Remaining/current courses are computed on read, never
 * duplicated. Requirements: req 54-56.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const transcriptEntrySchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    academicYear: Number,
    season: { type: String, enum: ["Winter", "Spring", "Summer", "First Makeup", "Second Makeup"] },
    grade: String,
    passed: Boolean,
  },
  { timestamps: true }
);

module.exports = mongoose.model("TranscriptEntry", transcriptEntrySchema);
