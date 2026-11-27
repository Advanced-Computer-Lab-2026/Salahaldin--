/**
 * models/MandatoryCourseRemovalRequest.js
 *
 * Advisor asks to remove a mandatory course from a student's eligible list;
 * Coordinator decides. Requirements: req 64-69.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const mandatoryCourseRemovalRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: String, // free text — valid cases are validated as business logic, not an enum
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
    responseNote: String,
    respondedBy: { type: Schema.Types.ObjectId, ref: "User" },
    respondedAt: Date,
  },
  { timestamps: true }
);

// The Coordinator's list (req 65) is sorted newest first; the search (req 66) looks requests up by
// student, requesting advisor or course. student + course also serves req 64's duplicate check.
mandatoryCourseRemovalRequestSchema.index({ createdAt: -1, _id: -1 });
mandatoryCourseRemovalRequestSchema.index({ student: 1, course: 1 });
mandatoryCourseRemovalRequestSchema.index({ requestedBy: 1 });
mandatoryCourseRemovalRequestSchema.index({ course: 1 });

// One Pending removal request per student and course (req 64), enforced by the database so two submits
// at the same moment cannot both create one.
mandatoryCourseRemovalRequestSchema.index({ student: 1, course: 1 }, { unique: true, partialFilterExpression: { status: "Pending" }, name: "one_pending_per_student_course" });

module.exports = mongoose.model("MandatoryCourseRemovalRequest", mandatoryCourseRemovalRequestSchema);
