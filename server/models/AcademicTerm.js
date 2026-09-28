/**
 * models/AcademicTerm.js
 *
 * One document per Winter/Spring/Summer term. Its deadlines gate advising
 * and normal-student swap features. Requirements: req 16-17.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const academicTermSchema = new Schema(
  {
    year: { type: Number, required: true },
    season: { type: String, enum: ["Winter", "Spring", "Summer"], required: true },
    // req 16-17: the six dates that define the registration and advising season
    termStart: Date,
    termEnd: Date,
    teachingStart: Date,
    teachingEnd: Date,
    advisingDeadline: Date,
    normalSwapDeadline: Date, // normal-student whole-schedule-swap deadline
  },
  { timestamps: true }
);

module.exports = mongoose.model("AcademicTerm", academicTermSchema);
