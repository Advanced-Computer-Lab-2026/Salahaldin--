/**
 * models/User.js
 *
 * Single collection for all six roles, distinguished by `role`. No Mongoose
 * discriminators (Decision 1) — role-specific fields stay `null` for roles
 * that don't use them. Requirements: req 1, 4, 10, 14-15, 59.
 *
 * role has five values: "NormalStudent", "AdvisingStudent", "Advisor",
 * "Coordinator", "Administrator". The scaffold zip / Backend Data Model
 * instead used role "Student" plus a studentType of Normal or Advising; the
 * team kept five role values on 2026-09-28 so authorize() alone can tell the
 * two student types apart. There is therefore no studentType field: the
 * "student type" shown in profiles and filters (req 4, 6, 8) is derived from
 * role.
 *
 * Sprint 3 added a sixth role, "Instructor": a teacher who logs in to see their schedule, tutorial groups and the
 * students in them (services/InstructorService.js). An Instructor is either a Lecturer (teaches lectures only) or a
 * TA (teaches tutorials and labs only), never both: teachingRole.
 *
 * Passwords and password-reset OTPs are stored in PLAINTEXT on purpose
 * (HANDOVER Decision 4) — do not add hashing.
 *
 * Deliverable: the fields follow the team's Backend Data Model doc (via the
 * scaffold zip), except role (above) and the fields marked "added", which
 * cover the Requirements sheet. Confirm those against the Data Model doc and
 * update the doc to match. Business rules belong in controllers and
 * services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const userSchema = new Schema(
  {
    fullName: { type: String, required: true },
    gucEmail: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // PLAINTEXT on purpose (HANDOVER Decision 4) — do not add bcrypt/argon2 here.
    password: { type: String, required: true },
    role: {
      type: String,
      // added Sprint 3: "Instructor" — teaches course offerings (matched by name, services/InstructorService.js)
      enum: ["NormalStudent", "AdvisingStudent", "Advisor", "Coordinator", "Administrator", "Instructor"],
      required: true,
    },
    isActive: { type: Boolean, default: true }, // req 10; only active accounts may log in (req 1)
    // Also PLAINTEXT (Decision 4): written by a reset request, checked on verify (req 2).
    passwordResetOTP: {
      code: String,
      expiresAt: Date,
    },

    // --- Student-only fields (NormalStudent and AdvisingStudent) ---
    studentId: String, // e.g. 64-12345, the sheet's example (req 50)
    faculty: String, // added — Evaluation DB tab lists each student's faculty (MET)
    major: { type: String, enum: ["CS", "DMET"] },
    currentSemester: Number,
    academicStanding: { type: String, enum: ["Good Academic Standing", "Probation"] },
    gpa: Number,
    completedHours: Number,
    walletBalance: { type: Number, default: 0 },

    // --- AdvisingStudent-only fields ---
    assignedAdvisor: { type: Schema.Types.ObjectId, ref: "User" },
    // added — req 14: reassignment must preserve the student's advisor history.
    advisorHistory: [
      {
        advisor: { type: Schema.Types.ObjectId, ref: "User" },
        assignedAt: Date,
        unassignedAt: Date,
      },
    ],
    advisingReason: {
      type: String,
      enum: ["Probation", "More Than Two Failed Courses", "Unattended Courses", "Undeclared Major", "Transfer"],
    },
    consecutiveProbationSemesters: Number, // added — req 118: warning email after the second in a row
    probationWarningSentAt: Date, // added — req 118: set once the email is sent, so it goes out only once

    // --- Advisor-only fields ---
    // added — req 11-12: true once a Coordinator adds this advisor, false once removed.
    // Removal never deletes the User, so their past actions stay in the activity history.
    inAdvisingSystem: Boolean,

    // --- Instructor-only fields ---
    // added Sprint 3: a Lecturer teaches only the lectures of their offerings, a TA only the tutorials and labs.
    teachingRole: { type: String, enum: ["Lecturer", "TA"] },
  },
  { timestamps: true }
);

// Never let password or the reset OTP leave the server, even by accident —
// every res.json({ data: user }) in every controller relies on this.
userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.passwordResetOTP;
    return ret;
  },
});

module.exports = mongoose.model("User", userSchema);
