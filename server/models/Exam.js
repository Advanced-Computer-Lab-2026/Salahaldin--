/**
 * models/Exam.js
 *
 * One course offering's exam in one exam period: when it sits (date + session), in which rooms, and, for a Final in
 * Winter or Spring, its second-chance midterm sitting. Exam timetabling (Sprint 3, new requirement, req TBD (exams)).
 * Not in the Backend Data Model doc yet: add it there.
 *
 * A period gets one exam per published offering of its term when it is created; each starts Unplaced. The generator
 * places them (Scheduled) or says why it couldn't (unplacedReason). The Administrator marks a course that has no exam
 * (a bachelor project, say) as NoExam.
 *
 * Deliverable: business rules are in services/ExamPeriodService.js and the exam timetabling services, not in the
 * schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const roomShare = { _id: false, room: { type: Schema.Types.ObjectId, ref: "Room" }, seats: Number };

const examSchema = new Schema(
  {
    examPeriod: { type: Schema.Types.ObjectId, ref: "ExamPeriod", required: true },
    offering: { type: Schema.Types.ObjectId, ref: "CourseOffering", required: true },
    course: { type: Schema.Types.ObjectId, ref: "Course", required: true }, // copied from the offering, for labels and sorting
    date: Date, // null while Unplaced or NoExam
    session: Number, // index into examPeriod.sessions (an "Exam" session); null while Unplaced or NoExam
    rooms: [roomShare], // a large exam is split across rooms; a room can also hold several exams
    studentCount: Number, // roster size at the last generate or move
    status: { type: String, enum: ["Scheduled", "Unplaced", "NoExam"], default: "Unplaced" },
    unplacedReason: String, // "No clash-free session", "Not enough seats in any free session"
    pinned: { type: Boolean, default: false }, // set by a Coordinator move; regenerating keeps it where it is
    // added — req TBD (exams): the second-chance midterm sitting, Final periods of Winter and Spring terms only
    secondChance: {
      students: [
        { _id: false, student: { type: Schema.Types.ObjectId, ref: "User" }, addedBy: { type: Schema.Types.ObjectId, ref: "User" }, addedAt: Date, reason: String },
      ],
      session: Number, // the SecondChance session paired with this exam's session; null when there are no students
      rooms: [roomShare],
    },
  },
  { timestamps: true }
);

// One exam per offering per period.
examSchema.index({ examPeriod: 1, offering: 1 }, { unique: true });

module.exports = mongoose.model("Exam", examSchema);
