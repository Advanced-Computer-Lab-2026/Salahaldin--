/**
 * services/RequestReviewService.js
 *
 * Shared rules for the Coordinator's review lists of advising requests,
 * starting with mandatory-course removal requests (req 65, 66).
 *
 * - readText / readChoice / readObjectId: read one query parameter safely;
 *   requireObjectId: check an :id route parameter (req 68).
 * - submittedRange: turn ?submittedFrom=YYYY-MM-DD&submittedTo=YYYY-MM-DD
 *   into a Mongo date range. Days are calendar days in Africa/Cairo (THEME.md
 *   copy rules), and both ends are inclusive (req 67).
 * - matchingUserIds / matchingCourseIds: the ids a free-text search matches,
 *   so a list can be searched by student ID, advisor name or GUC email and
 *   course code without loading every document first (req 66).
 * - readDecision: validate a decision body ({ decision, responseNote }) (req 69).
 * - decideOnce: write a decision only while the document is still waiting,
 *   in one atomic update, so two Coordinators can never both decide it (req 69).
 * - person / courseSummary: the fields every review list shows for a
 *   student, an advisor and a course.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
const Course = require("../models/Course");

const NOTE_MAX = 1000;
const TIME_ZONE = "Africa/Cairo";

// { decision, responseNote } from the request body, validated.
function readDecision(body, allowed) {
  const { decision, responseNote } = body || {};
  if (!allowed.includes(decision)) throw httpError(400, `decision must be one of: ${allowed.join(", ")}`);
  if (typeof responseNote !== "string" || !responseNote.trim()) {
    throw httpError(400, "Write a response note that explains the decision");
  }
  const note = responseNote.trim();
  if (note.length > NOTE_MAX) throw httpError(400, `The response note must be at most ${NOTE_MAX} characters`);
  return { decision, responseNote: note };
}

// Applies `update` only if the document still has `waitingStatus`. Returns the updated document.
// 404 when it does not exist, 409 when someone already decided it.
async function decideOnce(Model, id, waitingStatus, update, label, options = {}) {
  requireObjectId(id, `${label} id`);
  const updated = await Model.findOneAndUpdate({ _id: id, status: waitingStatus }, update, {
    new: true,
    runValidators: true,
    ...options,
  });
  if (updated) return updated;
  const existing = await Model.findById(id).select("status").lean();
  if (!existing) throw httpError(404, `${label} not found`);
  throw httpError(409, `This ${label.toLowerCase()} was already decided (status: ${existing.status})`);
}

// The person fields every review list shows.
const PERSON_FIELDS = "fullName gucEmail studentId role major currentSemester";

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// A NUL character is dropped: MongoDB refuses it inside a pattern, and no stored name, ID or code contains one.
const escapeRegex = (text) => text.replace(/\0/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A query parameter as a trimmed string; "" and missing both mean "not set".
function readText(query, name) {
  const value = query[name];
  if (value === undefined) return "";
  if (typeof value !== "string") throw httpError(400, `Query parameter "${name}" must be a single value`);
  return value.trim();
}

function readChoice(query, name, allowed) {
  const value = readText(query, name);
  if (value && !allowed.includes(value)) {
    throw httpError(400, `Invalid ${name}. Allowed values: ${allowed.join(", ")}`);
  }
  return value;
}

function readObjectId(query, name) {
  const value = readText(query, name);
  if (value && !mongoose.isObjectIdOrHexString(value)) throw httpError(400, `Invalid ${name}`);
  return value;
}

// A route parameter that must be an id; 400 otherwise, so a typo never reaches the database.
function requireObjectId(value, label) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) throw httpError(400, `Invalid ${label}`);
  return value;
}

// Offset of Africa/Cairo from UTC (in ms) at the given instant. Cairo has summer time, so this changes.
function cairoOffset(timestamp) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(timestamp));
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(timestamp / 1000) * 1000;
}

// 00:00 in Cairo on the given calendar day, as a real instant.
function cairoMidnight(year, month, day) {
  const wallClock = Date.UTC(year, month - 1, day);
  let instant = wallClock - cairoOffset(wallClock);
  instant = wallClock - cairoOffset(instant); // second pass settles days that change offset
  return new Date(instant);
}

function readDay(query, name) {
  const text = readText(query, name);
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) throw httpError(400, `${name} must be a date written as YYYY-MM-DD`);
  const [year, month, day] = match.slice(1).map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw httpError(400, `${name} is not a real calendar date`);
  }
  return { year, month, day };
}

// { $gte, $lt } for the inclusive Cairo-day range, or null when neither end is set.
function submittedRange(query, fromName = "submittedFrom", toName = "submittedTo") {
  const from = readDay(query, fromName);
  const to = readDay(query, toName);
  if (!from && !to) return null;
  const range = {};
  if (from) range.$gte = cairoMidnight(from.year, from.month, from.day);
  if (to) range.$lt = cairoMidnight(to.year, to.month, to.day + 1);
  if (range.$gte && range.$lt && range.$gte >= range.$lt) {
    throw httpError(400, `${fromName} must be on or before ${toName}`);
  }
  return range;
}

// Users of the given roles whose student ID, full name or GUC email contains the search text.
async function matchingUserIds(search, roles, fields = ["studentId", "fullName", "gucEmail"]) {
  const pattern = new RegExp(escapeRegex(search), "i");
  const users = await User.find({ role: { $in: roles }, $or: fields.map((field) => ({ [field]: pattern })) })
    .select("_id")
    .lean();
  return users.map((user) => user._id);
}

// Courses whose code matches the search, ignoring spaces: "CSEN501", "csen 501" and "CSEN 501" all match.
async function matchingCourseIds(search) {
  const compact = search.replace(/\s+/g, "");
  if (!compact) return [];
  const pattern = new RegExp(compact.split("").map(escapeRegex).join("\\s*"), "i");
  const courses = await Course.find({ courseCode: pattern }).select("_id").lean();
  return courses.map((course) => course._id);
}

function person(user) {
  if (!user || !user._id) return null;
  return {
    id: user._id,
    fullName: user.fullName,
    gucEmail: user.gucEmail,
    ...(user.studentId !== undefined ? { studentId: user.studentId || null } : {}),
    ...(user.major !== undefined ? { major: user.major || null } : {}),
    ...(user.currentSemester !== undefined ? { currentSemester: user.currentSemester ?? null } : {}),
  };
}

function courseSummary(course) {
  if (!course || !course._id) return null;
  return {
    id: course._id,
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: course.creditHours ?? null,
    offeringSeason: course.offeringSeason || [],
  };
}

module.exports = {
  httpError,
  escapeRegex,
  readText,
  readChoice,
  readObjectId,
  requireObjectId,
  submittedRange,
  cairoMidnight,
  matchingUserIds,
  matchingCourseIds,
  readDecision,
  decideOnce,
  PERSON_FIELDS,
  person,
  courseSummary,
};
