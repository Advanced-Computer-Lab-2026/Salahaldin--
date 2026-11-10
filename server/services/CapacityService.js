/**
 * services/CapacityService.js
 *
 * Atomic slot-capacity increment/decrement helpers on CourseOffering
 * (findOneAndUpdate with an array filter on the embedded slot), used
 * anywhere a student is assigned/removed from a slot so two users can never
 * take the same last seat (req 76-78, 48).
 *
 * Deliverable: export take-a-seat / release-a-seat helpers. Each is a single
 * conditional findOneAndUpdate (the seat is only taken if one is left) that
 * reports whether it succeeded — never read-then-write.
 */

const CourseOffering = require("../models/CourseOffering");

// Takes (delta > 0) or releases (delta < 0) seats in one slot, in a single conditional write that
// changes assignedCount and remainingCapacity together. Seats are only taken if that many are left,
// and only released if that many are taken. Returns true when the write happened.
// options is passed to the write, e.g. { session } to make it part of a transaction (req 69).
async function changeSeats(offeringId, slotId, delta, options = {}) {
  if (delta === 0) return true;
  const guard = delta > 0 ? { remainingCapacity: { $gte: delta } } : { assignedCount: { $gte: -delta } };
  const result = await CourseOffering.updateOne(
    { _id: offeringId, slots: { $elemMatch: { _id: slotId, ...guard } } },
    { $inc: { "slots.$.assignedCount": delta, "slots.$.remainingCapacity": -delta } },
    options
  );
  return result.modifiedCount === 1;
}

const takeSeats = (offeringId, slotId, count = 1, options = {}) => changeSeats(offeringId, slotId, count, options);
const releaseSeats = (offeringId, slotId, count = 1, options = {}) => changeSeats(offeringId, slotId, -count, options);

// Applies several seat changes as one unit: [{ offeringId, slotId, delta }]. Releases go first, so a
// seat freed in this same batch can be taken by someone else in it. If any change can't be made
// (e.g. another user took the last seat a moment ago), the ones already made are undone and
// { ok: false, failed } names the change that failed. Otherwise { ok: true }.
async function applySeatChanges(changes) {
  const ordered = changes.filter((c) => c.delta !== 0).sort((a, b) => a.delta - b.delta);
  const done = [];
  for (const change of ordered) {
    if (await changeSeats(change.offeringId, change.slotId, change.delta)) {
      done.push(change);
      continue;
    }
    for (const made of done.reverse()) await changeSeats(made.offeringId, made.slotId, -made.delta);
    return { ok: false, failed: change };
  }
  return { ok: true };
}

module.exports = { takeSeats, releaseSeats, applySeatChanges };
