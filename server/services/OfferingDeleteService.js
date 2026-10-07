/**
 * services/OfferingDeleteService.js
 *
 * Rules for deleting a course offering or one of its slots (req 26). Each function throws a 409 with a
 * readable message when the deletion must be refused, and returns normally when it is allowed.
 *
 * An offering or slot can't be deleted while students are assigned to it. Students count as assigned when
 *   - a slot's assignedCount is above 0, or
 *   - a student schedule (Normal or Advising, any status, drafts included) still points at it, or
 *   - a standard schedule template still points at it (students' schedules are created from templates).
 * Deleting it anyway would leave those schedules and templates pointing at nothing.
 * An offering must also keep at least one slot (req 22 requires one), so the last slot can't be deleted on
 * its own: delete the whole offering instead.
 * Deleting a slot must also keep the group links valid (the req 22 rules):
 * e.g. the last session of group 2's lecture can't go while tutorial 23 still belongs to group 2, or while it
 * is the only lecture group of an eligible group. Only problems the deletion creates count.
 *
 * Schedules and templates point at an offering with courses[].offering and at a slot with courses[].slots[].slotId.
 */

const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const { slotLabel, slotName } = require("./OfferingSlotsService");

const groupKey = (g) => `${g.major}-${g.semester}`;
const groupText = (g) => `${g.major} semester ${g.semester}`;
const listOf = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

// Why deleting `slot` would break the group links (req 22), or [] when it wouldn't. Only a lecture group's
// last session matters: the tutorials/labs that belong to that group, and the eligible groups it is the only
// lecture group of. Old offerings without links never block anything here.
function brokenLinks(offering, slot) {
  if (slot.type !== "Lecture") return [];
  const others = (offering.slots || []).filter((s) => String(s._id) !== String(slot._id));
  if (others.some((s) => s.type === "Lecture" && s.groupNumber === slot.groupNumber)) return [];
  const reasons = [];
  const dependents = [...new Set(others.filter((s) => s.type !== "Lecture" && s.lectureGroup === slot.groupNumber).map(slotName))];
  if (dependents.length > 0) reasons.push(`${listOf(dependents)} ${dependents.length === 1 ? "belongs" : "belong"} to group ${slot.groupNumber}`);
  const covered = new Set(others.filter((s) => s.type === "Lecture").flatMap((s) => (s.eligibleGroups || []).map(groupKey)));
  const orphaned = (slot.eligibleGroups || []).filter((g) => !covered.has(groupKey(g))).map(groupText);
  if (orphaned.length > 0) reasons.push(`${listOf(orphaned)} would have no lecture group`);
  return reasons;
}

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// How many student schedules and standard schedule templates match `filter`.
async function countUsers(filter) {
  const [normal, advising, templates] = await Promise.all([
    NormalStudentSchedule.countDocuments(filter),
    AdvisingStudentSchedule.countDocuments(filter),
    StandardScheduleTemplate.countDocuments(filter),
  ]);
  return { schedules: normal + advising, templates };
}

function usedBy({ schedules, templates }) {
  return [
    schedules > 0 && `${schedules} student schedule(s) still use it`,
    templates > 0 && `${templates} standard schedule template(s) still use it`,
  ].filter(Boolean);
}

// `offering` is the lean offering, `code` its course code (or "The offering").
async function assertCanDeleteOffering(offering, code) {
  const blockers = [];

  const assigned = (offering.slots || []).filter((s) => s.assignedCount > 0);
  if (assigned.length > 0) {
    const total = assigned.reduce((sum, s) => sum + s.assignedCount, 0);
    blockers.push(`${total} student(s) are assigned to ${assigned.map(slotLabel).join(", ")}`);
  }
  blockers.push(...usedBy(await countUsers({ "courses.offering": offering._id })));

  if (blockers.length > 0) {
    fail(409, `Cannot delete ${code}: ${blockers.join("; ")}. Move or remove those assignments first.`);
  }
}

// `slot` is one entry of offering.slots.
async function assertCanDeleteSlot(offering, slot, code) {
  const rules = [];
  const blockers = [];

  if ((offering.slots || []).length <= 1) {
    rules.push("it is the last slot of the offering (delete the whole offering instead)");
  }
  else {
    const broken = brokenLinks(offering, slot);
    if (broken.length > 0) {
      rules.push(
        `it is group ${slot.groupNumber}'s last lecture session, and ${broken.join(", and ")}. First use Edit offering to move those tutorials/labs to another group or give those students another lecture group, or delete the whole offering`
      );
    }
  }
  if (slot.assignedCount > 0) blockers.push(`${slot.assignedCount} student(s) are assigned to it`);
  blockers.push(...usedBy(await countUsers({ "courses.slots.slotId": slot._id })));

  if (rules.length > 0 || blockers.length > 0) {
    const reason = [...rules, ...blockers].join("; ");
    const advice = blockers.length > 0 ? " Move or remove those assignments first." : "";
    fail(409, `Cannot delete ${slotLabel(slot)} of ${code}: ${reason}.${advice}`);
  }
}

module.exports = { assertCanDeleteOffering, assertCanDeleteSlot };