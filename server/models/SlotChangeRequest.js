/**
 * models/SlotChangeRequest.js
 *
 * Advising Student single-slot change request. `currentSlot` is a live
 * reference (checks today's actual seat counts at approval time).
 * Requirements: req 40-48.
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

const slotChangeRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    schedule: { type: Schema.Types.ObjectId, ref: "AdvisingStudentSchedule", required: true },
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    // LIVE reference, not a snapshot: approval checks today's actual seat counts.
    currentSlot: {
      offering: { type: Schema.Types.ObjectId, ref: "CourseOffering" },
      slotId: Schema.Types.ObjectId,
      type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] },
    },
    preferenceNote: String,
    status: { type: String, enum: ["Pending", "Approved", "Rejected", "Withdrawn"], default: "Pending" },
    approvedReplacementSlot: {
      offering: { type: Schema.Types.ObjectId, ref: "CourseOffering" },
      slotId: Schema.Types.ObjectId,
      type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] },
    },
    responseNote: String,
    respondedBy: { type: Schema.Types.ObjectId, ref: "User" },
    respondedAt: Date,
  },
  { timestamps: true }
);

// One Pending request per assigned slot (req 40), enforced by the database so two submits at the same
// moment cannot both create one.
slotChangeRequestSchema.index({ student: 1, "currentSlot.slotId": 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });

module.exports = mongoose.model("SlotChangeRequest", slotChangeRequestSchema);
