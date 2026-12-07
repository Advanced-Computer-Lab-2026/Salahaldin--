/**
 * models/ExamPeriod.js
 *
 * A term's Midterm or Final exam period: the days exams may be held, the daily sessions, and where the timetable
 * stands (Draft, Generated, Published). Exam timetabling (Sprint 3, new requirement, req TBD (exams)). Not in the
 * Backend Data Model doc yet: add it there.
 *
 * Dates are calendar days stored as midnight UTC, like AcademicTerm. Exam days are every day from startDate to
 * endDate except Fridays and the holidays in excludedDates. Every day has the same sessions, in time order.
 *
 * Deliverable: business rules (which kinds a season allows, default sessions, which session layouts are valid, when a
 * period can change) are in services/ExamPeriodService.js and controllers/ExamPeriodsController.js, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const examPeriodSchema = new Schema(
  {
    academicTerm: { type: Schema.Types.ObjectId, ref: "AcademicTerm", required: true },
    kind: { type: String, enum: ["Midterm", "Final"], required: true }, // a Summer term has a Final only
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    // Holidays inside the period: no exams that day. The timetable shows them as labelled empty days ("Arafat Day").
    excludedDates: [{ _id: false, date: Date, label: String }],
    // The daily sessions, in time order. "SecondChance" sessions hold second-chance midterms (Winter/Spring Finals).
    sessions: [
      {
        _id: false,
        label: String, // "Final Exam", "Second chance MT"
        kind: { type: String, enum: ["Exam", "SecondChance"], default: "Exam" },
        startTime: String, // "11:00"
        endTime: String, // "14:00"
      },
    ],
    maxExamsPerDay: { type: Number, default: 2, min: 1 },
    status: { type: String, enum: ["Draft", "Generated", "Published"], default: "Draft" },
    revision: { type: Number, default: 0 }, // +1 on every publish; shown on the PDFs ("V3")
    generatedAt: Date,
    publishedAt: Date,
    generationStats: { placed: Number, unplaced: Number, clashes: Number, overloads: Number, backToBack: Number },
  },
  { timestamps: true }
);

// One Midterm and one Final period per term, enforced by the database so two creates at the same moment cannot both win.
examPeriodSchema.index({ academicTerm: 1, kind: 1 }, { unique: true });

module.exports = mongoose.model("ExamPeriod", examPeriodSchema);
