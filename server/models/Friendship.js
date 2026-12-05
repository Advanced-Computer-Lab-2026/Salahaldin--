/**
 * models/Friendship.js
 *
 * Friends between students (Sprint 3, new requirement: send, accept, decline and remove friends and friend requests).
 * One document per pair of students: a Pending request (from `requester` to `recipient`) that becomes Accepted.
 * Declining, cancelling and removing delete the document, so the two may send a new request later.
 *
 * `pairKey` is the two user ids sorted and joined ("<smaller>_<larger>"). Its unique index means a pair has at most
 * one document whichever way the request went, so two requests at the same moment (or A -> B while B -> A) can never
 * both be saved.
 */

const mongoose = require("mongoose");
const { Schema } = mongoose;

const friendshipSchema = new Schema(
  {
    requester: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipient: { type: Schema.Types.ObjectId, ref: "User", required: true },
    pairKey: { type: String, required: true },
    status: { type: String, enum: ["Pending", "Accepted"], default: "Pending" },
    acceptedAt: Date,
  },
  { timestamps: true }
);

friendshipSchema.index({ pairKey: 1 }, { unique: true });
friendshipSchema.index({ requester: 1, status: 1 });
friendshipSchema.index({ recipient: 1, status: 1 });

// The key of a pair of users, the same whichever comes first.
friendshipSchema.statics.pairKeyOf = (a, b) => [String(a), String(b)].sort().join("_");

module.exports = mongoose.model("Friendship", friendshipSchema);
