/**
 * models/Room.js
 *
 * An exam room: where exams sit and how many students it seats with exam spacing. Exam timetabling (Sprint 3, new
 * requirement, req TBD (exams)). Not in the Backend Data Model doc yet: add it there.
 *
 * Only exam rooms are rooms here. Teaching rooms stay plain text on CourseOffering.slots[].room.
 * The real exam rooms (seeded): Exam Hall 1-3 (Exam Hall building), C7.01, C7.02, D1.001-D1.003 and H1-H20 in
 * buildings B, C, D and N.
 *
 * A room is never deleted, only deactivated (isActive: false), because exams keep pointing at the rooms they were
 * given. Codes are unique ignoring letter case ("h12" and "H12" are the same room), like course codes.
 *
 * Deliverable: business rules (what a valid code is, who may change a room) are in controllers/RoomsController.js,
 * not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const roomSchema = new Schema(
  {
    code: { type: String, required: true, trim: true }, // "Exam Hall 1", "C7.01", "H12"
    building: { type: String, trim: true }, // "Exam Hall building", "B", "C", "D", "N"
    capacity: { type: Number, required: true, min: 1 }, // seats for an exam
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// One room per code, ignoring case, enforced by the database so two creates at the same moment cannot both win.
roomSchema.index({ code: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

module.exports = mongoose.model("Room", roomSchema);
