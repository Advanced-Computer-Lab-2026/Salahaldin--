/**
 * models/ExamChangeLog.js
 *
 * One move of an exam by a Coordinator: from where, to where, why, and what the move did to its students at that
 * moment. Exam timetabling (Sprint 3, new requirement, req TBD (exams)). Not in the Backend Data Model doc yet: add it
 * there.
 *
 * Written once per move and never changed. Deleting a Draft period deletes its logs with its exams.
 *
 * Deliverable: the move rules are in services/ExamMoveService.js, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const place = {
  date: Date, // null when the exam was Unplaced
  session: Number,
  rooms: [{ _id: false, room: { type: Schema.Types.ObjectId, ref: "Room" }, seats: Number }],
};

const examChangeLogSchema = new Schema(
  {
    exam: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    examPeriod: { type: Schema.Types.ObjectId, ref: "ExamPeriod", required: true }, // added — req TBD (exams): delete logs with the period
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    from: place,
    to: place,
    impact: {
      clashes: Number,
      newClashes: Number,
      resolvedClashes: Number,
      overloads: Number,
      newOverloads: Number,
      resolvedOverloads: Number,
      newBackToBack: Number,
      newSecondChanceLoad: Number,
      roomFit: Boolean,
    },
    confirmed: { type: Boolean, default: false }, // added — req TBD (exams): the move created hard problems and was confirmed
    reason: String,
  },
  { timestamps: true }
);

examChangeLogSchema.index({ exam: 1, createdAt: -1 });

module.exports = mongoose.model("ExamChangeLog", examChangeLogSchema);
