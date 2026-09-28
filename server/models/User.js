/**
 * models/User.js
 *
 * Single collection for all five roles, distinguished by `role`. No Mongoose
 * discriminators (Decision 1) — role-specific fields stay `null` for roles
 * that don't use them.
 *
 * role is one of "NormalStudent", "AdvisingStudent", "Advisor",
 * "Coordinator" or "Administrator" (five values, agreed when the skeleton
 * was generated). The "student type" shown in profiles and filters (req 4,
 * 6, 8) is derived from it. The password and the password-reset OTP (with
 * its expiry) are stored in PLAINTEXT on purpose (HANDOVER Decision 4) — do
 * not add hashing.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 1, 4, 10, 14-15, 59), keeping
 * { timestamps: true }.
 */

const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
