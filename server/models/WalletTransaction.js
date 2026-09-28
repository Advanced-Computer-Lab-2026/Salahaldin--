/**
 * models/WalletTransaction.js
 *
 * Append-only ledger of wallet activity. `balanceAfter` snapshotted per row.
 * Requirements: req 89, 91, 102.
 *
 * Deliverable: keep these fields in step with the team's Backend Data Model
 * doc, which this field list follows (via the scaffold zip). Business rules
 * belong in controllers and services, not in the schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const walletTransactionSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["Credit", "Debit"], required: true },
    amount: { type: Number, required: true },
    relatedSettlement: { type: Schema.Types.ObjectId, ref: "ExtraHoursSettlement" },
    balanceAfter: Number,
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
