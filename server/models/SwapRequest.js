/**
 * models/SwapRequest.js
 *
 * Normal Student whole-schedule swap. Group/course set snapshotted at
 * submission/completion, not derived live. Requirements: req 35-39.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const swapRequestSchema = new Schema(
  {
    requester: { type: Schema.Types.ObjectId, ref: "User", required: true },
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    groupNumberAtSubmission: Number,
    courseCodeSet: [String],
    desiredGroupNumbers: [Number],
    status: { type: String, enum: ["Open", "Completed", "Withdrawn", "Expired"], default: "Open" },
    completedWith: { type: Schema.Types.ObjectId, ref: "User" },
    completedGroupNumber: Number,
  },
  { timestamps: true }
);

module.exports = mongoose.model("SwapRequest", swapRequestSchema);
