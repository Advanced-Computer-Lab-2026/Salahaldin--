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
    // added — req 91/93, card attempts only. select: false keeps them out of every read that doesn't ask for them: the
    // return token and the checkout address must never reach a response.
    gatewaySessionId: { type: String, select: false }, // the gateway's id for the checkout page
    gatewayReturnToken: { type: String, select: false }, // random; proves a return address is one we made
    gatewayCheckoutUrl: { type: String, select: false }, // to go back to a page that is still open
    failureReason: String, // why an attempt Failed, when we know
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
