/**
 * models/WalletTransaction.js
 *
 * Append-only ledger of wallet activity. `balanceAfter` snapshotted per row.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 89, 91, 102), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const walletTransactionSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("WalletTransaction", walletTransactionSchema);
