/**
 * models/AdvisingStudentSchedule.js
 *
 * Built manually by Advisor/Coordinator: Draft → Ready for Student Review →
 * Processed. `version` increments on reopen. Validation issues computed on
 * read, never stored. Requirements: req 62-82.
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

const advisingStudentScheduleSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    status: {
      type: String,
      enum: [
        "Not Started", "Draft", "Ready for Student Review", "Change Request Pending",
        "Pending Approval", "Awaiting Payment Choice", "Deferred to Next Installment",
        "Ready to Process", "Processed", "Reopened",
      ],
      default: "Not Started",
    },
    courses: [
      {
        course: { type: Schema.Types.ObjectId, ref: "Course" },
        offering: { type: Schema.Types.ObjectId, ref: "CourseOffering" },
        slots: [{ slotId: Schema.Types.ObjectId, type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] } }],
        isMandatory: Boolean,
      },
    ],
    bachelorProject: {
      included: { type: Boolean, default: false },
      season: { type: String, enum: ["Winter", "Spring"] },
    },
    readyForReviewAt: Date,
    // When the student confirmed this version after reviewing it. Processing (req 81) needs it; marking Ready,
    // reopening (req 82) or changing the courses clears it.
    studentConfirmedAt: Date,
    processedAt: Date,
    version: { type: Number, default: 0 }, // bumped on every reopen
  },
  { timestamps: true }
);

// One schedule per student per term. The database enforces it, so two "open draft" clicks at the same moment
// cannot both insert one (the student would then be stuck on "Multiple schedules exist").
advisingStudentScheduleSchema.index({ student: 1, academicTerm: 1 }, { unique: true });

module.exports = mongoose.model("AdvisingStudentSchedule", advisingStudentScheduleSchema);
