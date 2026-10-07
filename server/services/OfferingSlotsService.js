/**
 * services/OfferingSlotsService.js
 *
 * Checks for the lecture, tutorial and lab slots of a course offering. Used by
 * req 22 (create an offering) and meant for req 25 (update an offering or one
 * of its slots), so both apply the same rules and wording.
 *
 * A slot is one weekly session: { type, groupNumber, lectureGroup, day,
 * startTime, endTime, room, maxCapacity }.
 *  - Lecture: groupNumber is the group (L002 -> group 2), and eligibleGroups lists which of the
 *    offering's eligible groups ({ major, semester }) attend it (CS and DMET may share a lecture).
 *  - Tutorial / Lab: groupNumber is the tutorial / lab number (T023 / P023 -> 23),
 *    and lectureGroup is the group whose lectures those students attend (2).
 *    Tutorial 23 and lab 23 are the same students.
 * One group may meet more than once a week (two lectures, a double lab), so
 * several slots may share a type and number. assignedCount and
 * remainingCapacity are never read from the client: a new slot starts at 0
 * assigned and remainingCapacity = maxCapacity.
 */

const CourseOffering = require("../models/CourseOffering");

const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"];
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]; // the GUC week, no Friday
const MAX_GROUP_NUMBER = 99;
const MAX_CAPACITY = 500;
const MAX_ROOM_LENGTH = 30;
const MAJORS = ["CS", "DMET"];
const MAX_SEMESTER = 10;
const groupKey = (g) => `${g.major}-${g.semester}`;
const groupText = (g) => `${g.major} semester ${g.semester}`;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // 24-hour "HH:MM"

const isWholeNumber = (value) => Number.isInteger(value) || (typeof value === "string" && /^\d+$/.test(value.trim()));
const isGiven = (value) => value !== undefined && value !== null && value !== "";
const sameRoom = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
// "HH:MM" strings compare correctly as text, so two sessions overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// "group 2 lecture", "tutorial 23", "lab 23": lectures are named by their group, tutorials and labs by their number.
function slotName(slot) {
  return slot.type === "Lecture" ? `group ${slot.groupNumber} lecture` : `${slot.type.toLowerCase()} ${slot.groupNumber}`;
}

// "tutorial 23 (Saturday 11:45–13:15)"
function slotLabel(slot) {
  return `${slotName(slot)} (${slot.day} ${slot.startTime}–${slot.endTime})`;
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

  const numberName = type === "Lecture" ? "group number" : type ? `${type.toLowerCase()} number` : "groupNumber";
  const groupNumber = isWholeNumber(raw.groupNumber) ? Number(raw.groupNumber) : NaN;
  if (!(groupNumber >= 1 && groupNumber <= MAX_GROUP_NUMBER)) {
    problems.push(`${at}: the ${numberName} (groupNumber) must be a whole number from 1 to ${MAX_GROUP_NUMBER}.`);
  }

  // Tutorials and labs say which group's lectures their students attend. Whether it is required is
  // decided for the whole offering (findGroupProblems), because it depends on the offering's lectures.
  let lectureGroup = null;
  if (type && type !== "Lecture" && isGiven(raw.lectureGroup)) {
    lectureGroup = isWholeNumber(raw.lectureGroup) ? Number(raw.lectureGroup) : NaN;
    if (!(lectureGroup >= 1 && lectureGroup <= MAX_GROUP_NUMBER)) {
      problems.push(`${at}: lectureGroup (the group this ${type.toLowerCase()} belongs to) must be a whole number from 1 to ${MAX_GROUP_NUMBER}.`);
    }
  }

  // Lectures say which eligible groups attend them. Whether it is required, and whether those groups
  // are the offering's, is decided for the whole offering (findGroupProblems).
  let attendees;
  if (type === "Lecture" && raw.eligibleGroups !== undefined && raw.eligibleGroups !== null) {
    if (!Array.isArray(raw.eligibleGroups)) {
      problems.push(`${at}: eligibleGroups must be a list like [{ "major": "CS", "semester": 7 }].`);
    } else {
      attendees = [];
      for (const g of raw.eligibleGroups) {
        const major = typeof g?.major === "string" ? g.major.trim().toUpperCase() : "";
        const semester = Number(g?.semester);
        if (!MAJORS.includes(major) || !(Number.isInteger(semester) && semester >= 1 && semester <= MAX_SEMESTER)) {
          problems.push(`${at}: each eligible group needs a major (${MAJORS.join(" or ")}) and a semester from 1 to ${MAX_SEMESTER}.`);
        } else if (!attendees.some((a) => a.major === major && a.semester === semester)) {
          attendees.push({ major, semester });
        }
      }
    }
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
  const slot = { type, groupNumber, day, startTime, endTime, room, maxCapacity };
  if (type !== "Lecture" && lectureGroup !== null) slot.lectureGroup = lectureGroup;
  if (type === "Lecture" && attendees && attendees.length > 0) slot.eligibleGroups = attendees;
  return slot;
}

// The link between tutorials/labs and the groups whose lectures they attend, for one offering:
//  - when the offering has lectures, every tutorial and lab must say its group, and that group must exist;
//  - when it has none (a lab-only course), there is no group to name;
//  - all sessions of one tutorial / lab number, and tutorial N with lab N (the same students), share one group.
//  - every lecture group lists which of the offering's eligible groups attend it (filled in when the
//    offering has just one), all its sessions list the same ones, and every eligible group has a lecture group.
// Lecture slots without eligibleGroups get the offering's only eligible group here (the slots are updated).
function findGroupProblems(slots, code, offeringGroups = []) {
  const problems = [];

  const lectures = slots.filter((s) => s.type === "Lecture");
  const listedFor = new Map(); // lecture group -> { keys, slot }
  for (const lecture of lectures) {
    if (!lecture.eligibleGroups && offeringGroups.length === 1) lecture.eligibleGroups = [{ ...offeringGroups[0] }];
    const name = slotName(lecture);
    if (!lecture.eligibleGroups || lecture.eligibleGroups.length === 0) {
      problems.push(`${code}: say which eligible groups attend the ${name} (eligibleGroups; the offering is open to ${offeringGroups.map(groupText).join(", ") || "no groups yet"}).`);
      continue;
    }
    const foreign = lecture.eligibleGroups.filter((g) => !offeringGroups.some((o) => groupKey(o) === groupKey(g)));
    if (foreign.length > 0) {
      problems.push(`${code}: the ${name} is for ${foreign.map(groupText).join(", ")}, but the offering isn't open to ${foreign.length === 1 ? "that group" : "those groups"}. Add ${foreign.length === 1 ? "it" : "them"} to the offering's eligible groups, or take ${foreign.length === 1 ? "it" : "them"} off this lecture.`);
      continue;
    }
    const keys = lecture.eligibleGroups.map(groupKey).sort().join("|");
    const seen = listedFor.get(lecture.groupNumber);
    if (!seen) listedFor.set(lecture.groupNumber, { keys, slot: lecture });
    else if (seen.keys !== keys) {
      problems.push(`${code}: the sessions of the ${name} list different eligible groups. Give all of group ${lecture.groupNumber}'s sessions the same ones.`);
    }
  }
  if (lectures.length > 0 && problems.length === 0) {
    const covered = new Set([...listedFor.values()].flatMap((v) => v.slot.eligibleGroups.map(groupKey)));
    const missing = offeringGroups.filter((g) => !covered.has(groupKey(g)));
    if (missing.length > 0) {
      problems.push(`${code}: ${missing.map(groupText).join(", ")} ${missing.length === 1 ? "has" : "have"} no lecture group. Tick ${missing.length === 1 ? "it" : "them"} on one of the lecture groups.`);
    }
  }

  const lectureGroups = [...new Set(slots.filter((s) => s.type === "Lecture").map((s) => s.groupNumber))].sort((a, b) => a - b);
  const groupOfNumber = new Map(); // tutorial/lab number -> { group, slot }

  for (const slot of slots.filter((s) => s.type !== "Lecture")) {
    const name = slotName(slot);
    if (lectureGroups.length === 0) {
      if (slot.lectureGroup !== undefined) problems.push(`${code} has no lectures, so ${name} can't belong to a group. Remove its lectureGroup.`);
      continue;
    }
    if (slot.lectureGroup === undefined) {
      problems.push(`${code}: say which group ${name} belongs to (lectureGroup; its groups: ${lectureGroups.join(", ")}).`);
      continue;
    }
    if (!lectureGroups.includes(slot.lectureGroup)) {
      problems.push(`${code}: ${name} belongs to group ${slot.lectureGroup}, but there is no group ${slot.lectureGroup} lecture (its groups: ${lectureGroups.join(", ")}).`);
      continue;
    }
    const seen = groupOfNumber.get(slot.groupNumber);
    if (!seen) groupOfNumber.set(slot.groupNumber, { group: slot.lectureGroup, slot });
    else if (seen.group !== slot.lectureGroup) {
      problems.push(
        `${code}: ${slotName(seen.slot)} belongs to group ${seen.group} but ${name} belongs to group ${slot.lectureGroup}. ` +
          `Tutorial ${slot.groupNumber} and lab ${slot.groupNumber} are the same students, so give all their sessions the same group.`
      );
    }
  }
  return problems;
}

// Clashes between the slots of one offering:
//  - a room can't hold two sessions at once;
//  - one group, tutorial or lab can't be in two of its own sessions at once;
//  - tutorial N and lab N are the same students, so they can't overlap;
//  - a tutorial or lab can't overlap the lectures of the group it belongs to (tutorial 23 vs group 2's lectures).
function findClashesWithin(slots, code) {
  const problems = [];
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i];
      const b = slots[j];
      if (!overlaps(a, b)) continue;
      const lecture = a.type === "Lecture" ? a : b.type === "Lecture" ? b : null;
      const other = lecture === a ? b : a;
      if (sameRoom(a.room, b.room)) {
        problems.push(`${code}: room ${a.room} has two sessions at once: ${slotLabel(a)} and ${slotLabel(b)}.`);
      } else if (a.type === b.type && a.groupNumber === b.groupNumber) {
        problems.push(`${code}: ${slotName(a)} would be in two sessions at once: ${slotLabel(a)} and ${slotLabel(b)}.`);
      } else if (a.type !== "Lecture" && b.type !== "Lecture" && a.groupNumber === b.groupNumber) {
        problems.push(`${code}: ${slotLabel(a)} and ${slotLabel(b)} overlap, but tutorial ${a.groupNumber} and lab ${a.groupNumber} are the same students.`);
      } else if (lecture && other.type !== "Lecture" && other.lectureGroup === lecture.groupNumber) {
        problems.push(`${code}: ${slotLabel(other)} overlaps ${slotLabel(lecture)}, but ${slotName(other)} belongs to group ${lecture.groupNumber}, so its students attend that lecture.`);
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
          `Room ${slot.room} is already used on ${slot.day} ${taken.startTime}–${taken.endTime} by ${other.course?.courseCode || "another offering"} ${slotName(taken)}.`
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
  findGroupProblems,
  findClashesWithin,
  findRoomClashesInTerm,
  slotName,
  slotLabel,
};
