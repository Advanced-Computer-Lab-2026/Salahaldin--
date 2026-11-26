/**
 * models/GraduationPlan.js
 *
 * Advisor-authored plan assigning every remaining course to a future term.
 * `status` has no persisted "Rejected" value — rejection resets straight to
 * Draft (the one exception to the usual Pending/Approved/Rejected
 * convention). Requirements: req 103-107, 110-114.
 *
 * Deliverable: the fields follow the team's Backend Data Model doc (via the
 * scaffold zip). Fields marked "added" were added on 2026-09-28 to cover the
 * Requirements sheet; confirm them against the Data Model doc and add them
 * there. Business rules belong in controllers and services, not in the
 * schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const graduationPlanSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courseAssignments: [
      {
        course: { type: Schema.Types.ObjectId, ref: "Course" },
        academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm" },
      },
    ],
    exitExamCourse: { type: Schema.Types.ObjectId, ref: "Course" },
    // No "Rejected" on purpose: rejection resets the plan straight back to Draft (req 113).
    status: { type: String, enum: ["Draft", "Submitted", "Accepted"], default: "Draft" },
    submittedAt: Date, // added — req 111 filters by submission date; createdAt is when the draft began
    responseNote: String,
    respondedBy: { type: Schema.Types.ObjectId, ref: "User" },
    respondedAt: Date,
  },
  { timestamps: true }
);

// One draft per Advisor per student (req 104), enforced by the database so two saves at the same moment
// cannot both create a draft. Submitted and Accepted plans are not covered by this index.
graduationPlanSchema.index({ student: 1, createdBy: 1 }, { unique: true, partialFilterExpression: { status: "Draft" } });

module.exports = mongoose.model("GraduationPlan", graduationPlanSchema);
