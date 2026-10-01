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

const CourseOffering = require("../models/CourseOffering");
const AcademicTerm = require("../models/AcademicTerm");

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const SLOT_ORDER = { Lecture: 0, Tutorial: 1, Lab: 2 };

// Handlers throw; ErrorHandlerMiddleware turns err.statusCode into the response.
function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// remainingCapacity is always derived, so old or seeded data can't show a stale value.
function formatSlot(slot) {
  return {
    _id: slot._id,
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    maxCapacity: slot.maxCapacity,
    assignedCount: slot.assignedCount ?? 0,
    remainingCapacity: (slot.maxCapacity ?? 0) - (slot.assignedCount ?? 0),
  };
}

function sortSlots(slots) {
  return [...slots].sort(
    (a, b) =>
      (SLOT_ORDER[a.type] ?? 9) - (SLOT_ORDER[b.type] ?? 9) ||
      (a.groupNumber ?? 0) - (b.groupNumber ?? 0)
  );
}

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
