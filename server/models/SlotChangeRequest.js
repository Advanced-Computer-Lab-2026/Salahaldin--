/**
 * models/SlotChangeRequest.js
 *
 * Advising Student single-slot change request. `currentSlot` is a live
 * reference (checks today's actual seat counts at approval time).
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 40-48), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const slotChangeRequestSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("SlotChangeRequest", slotChangeRequestSchema);
