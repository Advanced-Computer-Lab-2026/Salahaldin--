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
    instructors: [String], // plain text names; an Instructor account whose fullName matches teaches it (services/InstructorService.js)
    eligibleGroups: [{ major: String, semester: Number }],
    publicationStatus: { type: String, enum: ["Published", "Unpublished"], default: "Unpublished" },
    slots: [
      {
        type: { type: String, enum: ["Lecture", "Tutorial", "Lab"] },
        groupNumber: Number, // Lecture: the group (L002 -> 2). Tutorial / Lab: the tutorial / lab number (T023 / P023 -> 23).
        // Tutorial and Lab only: the group (lecture group) its students attend, e.g. tutorial 23 -> group 2.
        // Their sessions must not overlap that group's lectures; a template (req 28) warns when it pairs them differently.
        lectureGroup: Number,
        // Lecture only: which of the offering's eligible groups attend this lecture group (CS and DMET can
        // share a lecture). Every eligible group needs a lecture group; a template (req 28) warns when it
        // uses a lecture group that isn't meant for its major and semester.
        eligibleGroups: { type: [{ _id: false, major: String, semester: Number }], default: undefined },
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

// One offering per course per term (req 22-24), enforced by the database so two duplicate-term
// requests at the same moment cannot copy every course twice.
courseOfferingSchema.index({ course: 1, academicTerm: 1 }, { unique: true });

module.exports = mongoose.model("CourseOffering", courseOfferingSchema);
