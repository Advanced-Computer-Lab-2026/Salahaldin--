/**
 * models/TranscriptEntry.js
 *
 * The only thing actually stored for academic history — completed courses
 * with grades. Remaining/current courses are computed on read, never
 * duplicated.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 54-56), keeping { timestamps:
 * true }.
 */

const mongoose = require("mongoose");

const transcriptEntrySchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("TranscriptEntry", transcriptEntrySchema);
