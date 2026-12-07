/**
 * One host's recurring office-hour windows and active slot reservations.
 * `host` is an Advisor, Coordinator or Instructor. Times are local to Africa/Cairo.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const windowSchema = new Schema(
  {
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 }, // Sunday = 0
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    appointmentDurationMinutes: { type: Number, required: true, min: 5, max: 480 },
  },
  { _id: true }
);

const reservationSchema = new Schema(
  {
    appointment: { type: Schema.Types.ObjectId, ref: "Appointment", required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
  },
  { _id: false }
);

const officeHoursSchema = new Schema(
  {
    host: { type: Schema.Types.ObjectId, ref: "User", required: true },
    officeLocation: { type: String, required: true, trim: true, maxlength: 240 },
    weeklyWindows: { type: [windowSchema], default: [] },
    blockedDates: { type: [String], default: [] }, // YYYY-MM-DD in Africa/Cairo
    reservations: { type: [reservationSchema], default: [] }, // active appointments only; atomic overlap guard
    revision: { type: Number, default: 0 },
  },
  { timestamps: true, optimisticConcurrency: true }
);

officeHoursSchema.index({ host: 1 }, { unique: true });

module.exports = mongoose.model("AdvisorOfficeHours", officeHoursSchema);
