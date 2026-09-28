/**
 * models/NormalStudentSchedule.js
 *
 * A Normal Student's actual schedule for a term — snapshotted from a
 * `StandardScheduleTemplate` at assignment time. Requirements: req 30-34.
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

const normalStudentScheduleSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    groupNumber: Number, // copied from the template; used to match swap-eligible groups
    courses: [
      {
        course: { type: Schema.Types.ObjectId, ref: "Course" },
        offering: { type: Schema.Types.ObjectId, ref: "CourseOffering" },
        slots: [{ slotId: Schema.Types.ObjectId, type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] } }],
      },
    ],
    status: {
      type: String,
      enum: ["Schedule Assigned", "Swap Request Open", "Swap Completed", "Swap Withdrawn", "Swap Expired"],
      default: "Schedule Assigned",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("NormalStudentSchedule", normalStudentScheduleSchema);
