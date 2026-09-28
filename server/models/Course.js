/**
 * models/Course.js
 *
 * Reusable course catalogue, independent of any term. Prerequisites
 * reference other `Course` documents. Requirements: req 18-21, 128.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const courseSchema = new Schema(
  {
    courseCode: { type: String, required: true, unique: true },
    courseName: { type: String, required: true },
    creditHours: Number, // feeds the 34/30/28/24-hour advising allowance rules
    courseType: { type: String, enum: ["Core", "Elective", "Huma"] },
    facultyMajor: [{ type: String, enum: ["CS", "DMET"] }],
    recommendedSemester: Number,
    offeringSeason: [{ type: String, enum: ["Winter", "Spring", "Summer"] }],
    prerequisites: [{ type: Schema.Types.ObjectId, ref: "Course" }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Course", courseSchema);
