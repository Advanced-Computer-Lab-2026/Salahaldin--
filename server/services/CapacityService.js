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

// TODO: implement the functions this service needs to export.
module.exports = {};
