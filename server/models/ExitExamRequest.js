/**
 * models/ExitExamRequest.js
 *
 * Advisor request to replace one unplaceable failed course with an exit
 * exam. Requirements: req 108-109, 115.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const exitExamRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    justification: String,
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
    responseNote: String,
    respondedBy: { type: Schema.Types.ObjectId, ref: "User" },
    respondedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("ExitExamRequest", exitExamRequestSchema);
