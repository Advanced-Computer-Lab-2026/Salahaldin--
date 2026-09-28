/**
 * models/ExtraHoursSettlement.js
 *
 * One row per payment attempt on an `ExtraHoursRequest` — kept separate so a
 * retried payment doesn't erase the earlier failed attempt. Requirements:
 * req 90-94, 97-102.
 *
 * Deliverable: the fields follow the team's Backend Data Model doc (via the
 * scaffold zip). Fields marked "added" were added on 2026-09-28 to cover the
 * Requirements sheet; confirm them against the Data Model doc and add them
 * there. Business rules belong in controllers and services, not in the
 * schema.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const extraHoursSettlementSchema = new Schema(
  {
    request: { type: Schema.Types.ObjectId, ref: "ExtraHoursRequest", required: true },
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    method: { type: String, enum: ["Wallet", "Gateway", "Deferred"], required: true },
    amount: Number,
    transactionReference: String,
    deferredChargeReference: String,
    installmentLabel: String, // plain label, not a modeled Installment entity
    // added "Pending" (gateway attempt in progress) and "Deferred" (outstanding charge on the
    // next installment, req 92): without them a deferred charge would have to be stored as
    // "Paid", which req 94 forbids.
    status: {
      type: String,
      enum: ["Pending", "Paid", "Deferred", "Failed", "Cancelled", "Refunded"],
      required: true,
    },
    // added — req 102: keep the reversal history (refund or deferred-charge cancellation).
    reversedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reversedAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("ExtraHoursSettlement", extraHoursSettlementSchema);
