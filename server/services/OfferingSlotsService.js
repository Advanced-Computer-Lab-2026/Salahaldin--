/**
 * services/OfferingSlotsService.js
 *
 * Checks for the lecture, tutorial and lab slots of a course offering. Used by
 * req 22 (create an offering) and meant for req 25 (update an offering or one
 * of its slots), so both apply the same rules and wording.
 *
 * A slot is one weekly session: { type, groupNumber, day, startTime, endTime,
 * room, maxCapacity }. One group may meet more than once a week (two lectures
 * of lecture group 2, a double lab), so several slots may share a type and
 * group number. assignedCount and remainingCapacity are never read from the
 * client: a new slot starts at 0 assigned and remainingCapacity = maxCapacity.
 */

const CourseOffering = require("../models/CourseOffering");

const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"];
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]; // the GUC week, no Friday
const MAX_GROUP_NUMBER = 99;
const MAX_CAPACITY = 500;
const MAX_ROOM_LENGTH = 30;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // 24-hour "HH:MM"

const isWholeNumber = (value) => Number.isInteger(value) || (typeof value === "string" && /^\d+$/.test(value.trim()));
const sameRoom = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
// "HH:MM" strings compare correctly as text, so two sessions overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// "Lecture group 2 (Saturday 10:00–11:30)"
function slotLabel(slot) {
  return `${slot.type} group ${slot.groupNumber} (${slot.day} ${slot.startTime}–${slot.endTime})`;
}

// Checks one slot from the request body and returns it cleaned (or null). Problems are pushed
// onto `problems`, each starting with `at` (e.g. "Slot 3") so the admin can find the row.
function readSlot(raw, at, problems) {
  if (!raw || typeof raw !== "object") {
    problems.push(`${at}: must be an object with type, groupNumber, day, startTime, endTime, room and maxCapacity.`);
    return null;
  }
  const before = problems.length;

  const type = SLOT_TYPES.find((t) => t.toLowerCase() === String(raw.type ?? "").trim().toLowerCase());
  if (!type) problems.push(`${at}: type must be Lecture, Tutorial or Lab.`);

  const groupNumber = isWholeNumber(raw.groupNumber) ? Number(raw.groupNumber) : NaN;
  if (!(groupNumber >= 1 && groupNumber <= MAX_GROUP_NUMBER)) {
    problems.push(`${at}: groupNumber must be a whole number from 1 to ${MAX_GROUP_NUMBER}.`);
  }

  const day = DAYS.find((d) => d.toLowerCase() === String(raw.day ?? "").trim().toLowerCase());
  if (!day) problems.push(`${at}: day must be one of ${DAYS.join(", ")} (the GUC week has no Friday classes).`);

  const startTime = String(raw.startTime ?? "").trim();
  const endTime = String(raw.endTime ?? "").trim();
  if (!TIME.test(startTime) || !TIME.test(endTime)) {
    problems.push(`${at}: startTime and endTime must be 24-hour times like 08:15 and 09:45.`);
  } else if (endTime <= startTime) {
    problems.push(`${at}: endTime must be after startTime.`);
  }

  const room = typeof raw.room === "string" ? raw.room.trim().replace(/\s+/g, " ") : "";
  if (!room) problems.push(`${at}: room is required, for example H14 or C7.201.`);
  else if (room.length > MAX_ROOM_LENGTH) problems.push(`${at}: room must be at most ${MAX_ROOM_LENGTH} characters.`);

  const maxCapacity = isWholeNumber(raw.maxCapacity) ? Number(raw.maxCapacity) : NaN;
  if (!(maxCapacity >= 1 && maxCapacity <= MAX_CAPACITY)) {
    problems.push(`${at}: maxCapacity must be a whole number from 1 to ${MAX_CAPACITY}.`);
  }

  if (problems.length > before) return null;
  return { type, groupNumber, day, startTime, endTime, room, maxCapacity };
}

// Clashes between the slots of one offering: a room can't hold two sessions at once, and one group
// (same type and group number) can't be in two of its own sessions at once.
function findClashesWithin(slots, code) {
  const problems = [];
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i];
      const b = slots[j];
      if (!overlaps(a, b)) continue;
      if (sameRoom(a.room, b.room)) {
        problems.push(`${code}: room ${a.room} has two sessions at once: ${slotLabel(a)} and ${slotLabel(b)}.`);
      } else if (a.type === b.type && a.groupNumber === b.groupNumber) {
        problems.push(`${code}: ${a.type.toLowerCase()} group ${a.groupNumber} would be in two sessions at once: ${slotLabel(a)} and ${slotLabel(b)}.`);
      }
    }
  }
  return problems;
}

// Rooms already used at the same time by the other offerings of the same term.
// excludeOfferingId leaves out the offering being updated (req 25).
async function findRoomClashesInTerm(academicTermId, slots, excludeOfferingId) {
  const filter = { academicTerm: academicTermId };
  if (excludeOfferingId) filter._id = { $ne: excludeOfferingId };
  const others = await CourseOffering.find(filter).select("course slots").populate("course", "courseCode").lean();

  const problems = [];
  for (const slot of slots) {
    for (const other of others) {
      const taken = (other.slots || []).find((s) => s.room && sameRoom(s.room, slot.room) && overlaps(s, slot));
      if (taken) {
        problems.push(
          `Room ${slot.room} is already used on ${slot.day} ${taken.startTime}–${taken.endTime} by ${other.course?.courseCode || "another offering"} ${taken.type.toLowerCase()} group ${taken.groupNumber}.`
        );
        break;
      }
    }
  }
  return problems;
}

module.exports = {
  SLOT_TYPES,
  DAYS,
  readSlot,
  findClashesWithin,
  findRoomClashesInTerm,
  slotLabel,
};
