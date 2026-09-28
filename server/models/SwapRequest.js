/**
 * models/SwapRequest.js
 *
 * Normal Student whole-schedule swap. Group/course set snapshotted at
 * submission/completion, not derived live.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 35-39), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const swapRequestSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("SwapRequest", swapRequestSchema);
