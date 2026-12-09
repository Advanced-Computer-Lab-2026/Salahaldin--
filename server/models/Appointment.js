/**
 * Advisor/coordinator/instructor office-hour appointment requests and their audit history.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const eventSchema = new Schema(
  {
    action: { type: String, required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    actor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    message: { type: String, default: "", maxlength: 1000 },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const appointmentSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    host: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    startAt: { type: Date, required: true, index: true },
    endAt: { type: Date, required: true },
    officeLocation: { type: String, required: true, trim: true, maxlength: 240 },
    note: { type: String, default: "", trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected", "CancellationRequested", "Cancelled", "Completed", "NoShow", "Expired"],
      required: true,
      index: true,
    },
    isActive: { type: Boolean, required: true, default: true },
    cancellationMessage: { type: String, default: "", maxlength: 1000 },
    history: { type: [eventSchema], default: [] },
    reminderSentAt: { type: Date, default: null },
  },
  { timestamps: true, optimisticConcurrency: true }
);

// At most one pending or approved appointment per student with each host: a student can meet several people, but
// not book the same person twice. A pending request can be moved or withdrawn; terminal records stay in the
// collection so both parties can see appointment history.
appointmentSchema.index({ student: 1, host: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
appointmentSchema.index({ host: 1, startAt: 1 });

// The old rule allowed one active appointment per student in total, with a unique index on { student: 1 }. Mongoose
// creates new indexes but never drops old ones, so server.js calls this once at startup to remove it; it does
// nothing when the index is already gone.
appointmentSchema.statics.dropOnePerStudentIndex = async function dropOnePerStudentIndex() {
  const indexes = await this.collection.indexes().catch(() => []);
  const old = indexes.find((index) => index.unique && JSON.stringify(index.key) === JSON.stringify({ student: 1 }));
  if (!old) return false;
  await this.collection.dropIndex(old.name);
  return true;
};

module.exports = mongoose.model("Appointment", appointmentSchema);
