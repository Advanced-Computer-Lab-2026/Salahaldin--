/**
 * models/StandardScheduleTemplate.js
 *
 * Coordinator-authored "recipe" Normal Students get assigned to, by major +
 * semester + group. Requirements: req 28-30.
 *
 * Slot references declare their component as type: { type: String } on
 * purpose. The scaffold zip had a bare type: String next to slotId, which
 * makes Mongoose read the whole object as a String, silently dropping slotId
 * (fixed 2026-09-28).
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const standardScheduleTemplateSchema = new Schema(
  {
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    major: String,
    semester: Number,
    groupNumber: Number,
    courses: [
      {
        course: { type: Schema.Types.ObjectId, ref: "Course" },
        offering: { type: Schema.Types.ObjectId, ref: "CourseOffering" },
        slots: [{ slotId: Schema.Types.ObjectId, type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] } }],
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("StandardScheduleTemplate", standardScheduleTemplateSchema);
