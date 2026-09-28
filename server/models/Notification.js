/**
 * models/Notification.js
 *
 * In-app notifications. `message` is pre-rendered text at creation time — no
 * generic deep-link fields.
 *
 * Deliverable: fill in the schema fields from the team's Backend Data Model
 * doc (cross-check the Requirements sheet, req 5, 117-121), keeping {
 * timestamps: true }.
 */

const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    // TODO: fields per the Backend Data Model doc
  },
  { timestamps: true }
);

module.exports = mongoose.model("Notification", notificationSchema);
