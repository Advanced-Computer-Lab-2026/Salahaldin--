/**
 * models/CourseOffering.js
 *
 * A catalogue `Course` delivered in one specific `AcademicTerm`. Slots are
 * embedded, not their own collection (Decision 2). Requirements: req 22-27.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const courseOfferingSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    instructors: [String], // plain descriptive text — no Instructor role/login exists
    eligibleGroups: [{ major: String, semester: Number }],
    publicationStatus: { type: String, enum: ["Published", "Unpublished"], default: "Unpublished" },
    slots: [
      {
        type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] },
        groupNumber: Number,
        day: String,
        startTime: String,
        endTime: String,
        room: String,
        maxCapacity: Number,
        assignedCount: { type: Number, default: 0 },
        // System-calculated (req 22): maxCapacity - assignedCount. CapacityService must
        // change it in the same atomic write as assignedCount.
        remainingCapacity: Number,
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("CourseOffering", courseOfferingSchema);
