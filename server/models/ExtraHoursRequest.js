/**
 * models/ExtraHoursRequest.js
 *
 * The ask for extra credit hours + eligibility. `itemizedCost` snapshotted
 * at approval. Two separate status fields (matches req 84's listed columns).
 * Requirements: req 83-88, 95-96.
 *
 * Deliverable: the fields follow the team's Backend Data Model doc (via the
 * scaffold zip). Fields marked "added" were added on 2026-09-28 to cover the
 * Requirements sheet; confirm them against the Data Model doc and add them
 * there. Business rules belong in controllers and services, not in the
 * schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const extraHoursRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // added — req 83: the term and draft schedule the request is for, so its hours are never applied to another
    // term's schedule (req 91/92).
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm" },
    schedule: { type: Schema.Types.ObjectId, ref: "AdvisingStudentSchedule" },
    courses: [
      {
        course: { type: Schema.Types.ObjectId, ref: "Course" },
        hours: Number,
        costType: { type: String, enum: ["Repeated", "New"] },
      },
    ],
    // added — req 84 lists the eligibility checks as a column; snapshotted when requested.
    eligibilityChecks: [{ rule: String, passed: Boolean, detail: String }],
    itemizedCost: [
      {
        course: { type: Schema.Types.ObjectId, ref: "Course" },
        hours: Number,
        ratePerHour: Number,
        subtotal: Number,
      },
    ],
    totalCost: Number,
    // The two separate status fields req 84 lists as columns.
    coordinatorDecision: { type: String, enum: ["Pending", "Approved", "Rejected", "Withdrawn"], default: "Pending" },
    // added — req 90 (pay now vs. next installment) and req 86 (filter by it); null until chosen.
    settlementOption: { type: String, enum: ["Pay Now", "Next Installment"] },
    settlementStatus: {
      type: String,
      enum: ["Awaiting Payment Choice", "Paid", "Deferred to Next Installment", "Failed", "Cancelled", "Refunded"],
    },
    responseNote: String,
    respondedBy: { type: Schema.Types.ObjectId, ref: "User" },
    respondedAt: Date,
    // added — req 96: the advising schedule's status when this request was made (req 83 sets it), so a
    // withdrawal puts the schedule back to it. Without it the schedule goes back to Ready for Student Review
    // if it had been marked ready, else Draft.
    scheduleStatusBefore: String,
    // added — req 95: append-only status history (what happened, who, when, the statuses after it); requests made
    // before it existed have no invented history.
    events: [{ _id: false, action: String, actor: { type: Schema.Types.ObjectId, ref: "User" },
      at: { type: Date, default: Date.now }, coordinatorDecision: String, settlementStatus: String,
      settlementOption: String, note: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("ExtraHoursRequest", extraHoursRequestSchema);
