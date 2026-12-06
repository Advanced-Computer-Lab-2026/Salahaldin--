/**
 * controllers/RoomsController.js
 *
 * Request handlers for the `rooms` resource: the exam rooms the exam timetable seats students in (exam timetabling,
 * req TBD (exams)). Each handler is wired to its method, path and role guard in routes/RoomsRoutes.js, mounted at
 * /api/rooms.
 *
 * Input is checked inline (readRoomInput), and every problem is reported in one 400 so the admin fixes everything in
 * one go. Handlers throw on failure and never catch, except to turn a duplicate-key error into a 409;
 * ErrorHandlerMiddleware.js is the only place an error becomes an HTTP response. Successful responses use the
 * envelope { success: true, data, error: null }.
 *
 * There is no DELETE: a room is deactivated (isActive: false), never removed, because exams keep pointing at it.
 * Search, sorting and paging of the list happen in the client, as on every other list.
 */

const mongoose = require("mongoose");
const Room = require("../models/Room");

const MAX_CODE_LENGTH = 30;
const MAX_BUILDING_LENGTH = 40;
const MIN_CAPACITY = 1;
const MAX_CAPACITY = 1000;
// Room codes are compared ignoring case, so "h12" and "H12" are the same room (as the unique index in models/Room.js).
const IGNORE_CASE = { locale: "en", strength: 2 };
// Letters, digits, spaces and . - ( ) /: "Exam Hall 1", "C7.01", "D1.001", "H12".
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 .\-()/]*$/;
// The fields a create or an update may set. Anything else in the body is ignored.
const EDITABLE_FIELDS = ["code", "building", "capacity", "isActive"];
const ROOM_FIELDS = "code building capacity isActive createdAt updatedAt";

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const collapseSpaces = (value) => value.trim().replace(/\s+/g, " ");

// Accepts 150 or "150"; anything else (150.5, "", "abc", true) becomes NaN.
function toWholeNumber(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : NaN;
  if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) return Number(value);
  return NaN;
}

// Accepts true/false or "true"/"false"; anything else is null.
function toBoolean(value) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "false") return value === "true";
  return null;
}

// Checks every field of a room and returns the cleaned values. Collects all problems first and throws one 400.
function readRoomInput(body) {
  const problems = [];

  const code = typeof body.code === "string" ? collapseSpaces(body.code) : "";
  if (!code) problems.push("Room code is required.");
  else if (code.length > MAX_CODE_LENGTH) problems.push(`Room code must be at most ${MAX_CODE_LENGTH} characters.`);
  else if (!CODE_PATTERN.test(code)) problems.push("Room code may only use letters, digits, spaces and . - ( ) /, like H12 or C7.01.");

  let building = null;
  if (body.building !== undefined && body.building !== null && body.building !== "") {
    if (typeof body.building !== "string") problems.push("Building must be text.");
    else {
      building = collapseSpaces(body.building) || null;
      if (building && building.length > MAX_BUILDING_LENGTH) problems.push(`Building must be at most ${MAX_BUILDING_LENGTH} characters.`);
    }
  }

  const capacity = toWholeNumber(body.capacity);
  if (!(capacity >= MIN_CAPACITY && capacity <= MAX_CAPACITY)) {
    problems.push(`Capacity (exam seats) must be a whole number from ${MIN_CAPACITY} to ${MAX_CAPACITY}.`);
  }

  let isActive = true;
  if (body.isActive !== undefined) {
    isActive = toBoolean(body.isActive);
    if (isActive === null) problems.push("isActive must be true or false.");
  }

  if (problems.length > 0) throw httpError(400, problems.join(" "));
  return { code, building, capacity, isActive };
}

function readRoomId(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid room id");
  return id;
}

async function rejectDuplicateCode(code, exceptId) {
  const filter = exceptId ? { code, _id: { $ne: exceptId } } : { code };
  const duplicate = await Room.findOne(filter).collation(IGNORE_CASE).select("code").lean();
  if (duplicate) throw httpError(409, `A room with code ${duplicate.code} already exists.`);
}

// A save that loses a race with another save of the same code hits the unique index: the same 409.
async function saveOrConflict(write, code) {
  try {
    return await write();
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, `A room with code ${code} already exists.`);
    throw error;
  }
}

// Building first (rooms without one last), then code with numbers in natural order: H2 before H10.
function byBuildingThenCode(a, b) {
  if (!a.building !== !b.building) return a.building ? -1 : 1;
  return (
    String(a.building || "").localeCompare(String(b.building || ""), "en", { numeric: true, sensitivity: "base" }) ||
    a.code.localeCompare(b.code, "en", { numeric: true, sensitivity: "base" })
  );
}

// GET /api/rooms?active=true|false — req TBD (exams) — every exam room; with ?active, only active or inactive ones.
// 200 -> [{ _id, code, building, capacity, isActive, createdAt, updatedAt }]   by building, then code.
// 400 active is not true or false.
async function listRooms(req, res) {
  const filter = {};
  if (req.query.active !== undefined && req.query.active !== "") {
    const active = toBoolean(req.query.active);
    if (active === null) throw httpError(400, "active must be true or false");
    filter.isActive = active ? { $ne: false } : false;
  }
  const rooms = await Room.find(filter).select(ROOM_FIELDS).lean();
  res.json({ success: true, data: rooms.sort(byBuildingThenCode), error: null });
}

// GET /api/rooms/:id — req TBD (exams) — one exam room.
// 200 -> { _id, code, building, capacity, isActive, createdAt, updatedAt } · 400 invalid id · 404 not found.
async function getRoom(req, res) {
  const room = await Room.findById(readRoomId(req.params.id)).select(ROOM_FIELDS).lean();
  if (!room) throw httpError(404, "Room not found");
  res.json({ success: true, data: room, error: null });
}

// POST /api/rooms — req TBD (exams) — add an exam room.
// Body: { code, building?, capacity, isActive? (default true) }.
// 201 -> the room · 400 invalid fields (all listed) · 409 a room with that code exists (ignoring case).
async function createRoom(req, res) {
  const input = readRoomInput(req.body || {});
  await rejectDuplicateCode(input.code);
  const room = await saveOrConflict(() => Room.create(input), input.code);
  const data = await Room.findById(room._id).select(ROOM_FIELDS).lean();
  res.status(201).json({ success: true, data, error: null });
}

// PATCH /api/rooms/:id — req TBD (exams) — change a room, or deactivate / reactivate it with isActive.
// Body: any of { code, building, capacity, isActive }; send building: null or "" to clear it.
// 200 -> the room · 400 invalid id, nothing to update or invalid fields · 404 not found · 409 code taken.
async function updateRoom(req, res) {
  const id = readRoomId(req.params.id);
  const body = req.body || {};
  const sent = EDITABLE_FIELDS.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (sent.length === 0) throw httpError(400, `Send at least one field to update: ${EDITABLE_FIELDS.join(", ")}.`);

  const room = await Room.findById(id).lean();
  if (!room) throw httpError(404, "Room not found");

  const current = { code: room.code, building: room.building ?? null, capacity: room.capacity, isActive: room.isActive !== false };
  const input = readRoomInput({ ...current, ...Object.fromEntries(sent.map((field) => [field, body[field]])) });
  await rejectDuplicateCode(input.code, room._id);

  await saveOrConflict(() => Room.updateOne({ _id: room._id }, { $set: input }, { runValidators: true }), input.code);
  const data = await Room.findById(room._id).select(ROOM_FIELDS).lean();
  res.json({ success: true, data, error: null });
}

module.exports = { listRooms, getRoom, createRoom, updateRoom };
