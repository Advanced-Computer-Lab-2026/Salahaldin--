/**
 * controllers/AcademicTermsController.js
 *
 * Request handlers for the `academicTerms` resource: Academic term CRUD (req
 * 16-17). Each handler is wired to its method, path and role guard in
 * routes/AcademicTermsRoutes.js, mounted at /api/academicTerms.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const AcademicTerm = require("../models/AcademicTerm");

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const SEASONS = ["Winter", "Spring", "Summer"];
// The six dates req 16 defines: term start/end, teaching start/end, advising deadline and the
// normal-student whole-schedule-swap deadline. Only these (plus year and season) are read from the body.
const TERM_DATE_FIELDS = ["termStart", "termEnd", "teachingStart", "teachingEnd", "advisingDeadline", "normalSwapDeadline"];

// A term date is a calendar day. Terms store it as midnight UTC of that day (the client and every deadline check read
// it that way). A value sent with a time, e.g. "2026-12-01T01:00:00+02:00", is stored as the day it falls on in Cairo,
// so the advising and swap deadline checks agree on which day it is.
const cairoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });
const toTermDay = (date) => new Date(`${cairoDay.format(date)}T00:00:00.000Z`);

const isMissing = (value) => value === undefined || value === null || value === "";

// POST /api/academicTerms — req 16 — Create a term with its registration/advising/deadline dates.
async function createTerm(req, res) {
  const body = req.body || {};
  const { year, season } = body;

  if (isMissing(year)) throw httpError(400, "year is required");
  if (!Number.isInteger(year)) throw httpError(400, "year must be a whole number");
  if (isMissing(season)) throw httpError(400, "season is required");
  if (!SEASONS.includes(season)) throw httpError(400, `season must be one of ${SEASONS.join(", ")}`);

  // Every date is required and must be a date string (ISO 8601, e.g. "2027-02-06" or "2027-02-06T00:00:00.000Z").
  const dates = {};
  for (const field of TERM_DATE_FIELDS) {
    const value = body[field];
    if (isMissing(value)) throw httpError(400, `${field} is required`);
    if (typeof value !== "string") throw httpError(400, `${field} must be an ISO 8601 date string`);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw httpError(400, `${field} is not a valid date`);
    dates[field] = toTermDay(date);
  }

  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline } = dates;
  if (termStart >= termEnd) throw httpError(400, "termEnd must be after termStart");
  if (teachingStart < termStart) throw httpError(400, "teachingStart must be on or after termStart");
  if (teachingEnd > termEnd) throw httpError(400, "teachingEnd must be on or before termEnd");
  if (teachingStart >= teachingEnd) throw httpError(400, "teachingEnd must be after teachingStart");
  if (advisingDeadline < termStart || advisingDeadline > termEnd) {
    throw httpError(400, "advisingDeadline must fall within the term (termStart to termEnd)");
  }
  if (normalSwapDeadline < termStart || normalSwapDeadline > termEnd) {
    throw httpError(400, "normalSwapDeadline must fall within the term (termStart to termEnd)");
  }

  // One term per year + season.
  const existing = await AcademicTerm.findOne({ year, season }).lean();
  if (existing) throw httpError(409, `The ${season} ${year} term already exists`);

  const term = await AcademicTerm.create({ year, season, ...dates });

  res.status(201).json({ success: true, data: term, error: null });
}

// GET /api/academicTerms — no req # — List terms.
// Every logged-in user can read the terms: the term pickers (offerings, schedules, history) need them.
// Newest term first (by start date, then year), so the latest term is at the top of a dropdown.
async function listTerms(req, res) {
  const terms = await AcademicTerm.find().sort({ termStart: -1, year: -1 }).lean();
  res.json({ success: true, data: terms, error: null });
}

// PATCH /api/academicTerms/:id — req 17 — Update a term's dates.
async function updateTerm(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid academic term id");

  // Partial update: a field left out keeps its stored value. Anything outside year, season and the six dates is ignored.
  const body = req.body || {};
  const updatable = ["year", "season", ...TERM_DATE_FIELDS];
  if (!updatable.some((field) => body[field] !== undefined)) {
    throw httpError(400, `Send at least one of: ${updatable.join(", ")}`);
  }

  const updates = {};
  if (body.year !== undefined) {
    if (isMissing(body.year)) throw httpError(400, "year cannot be empty");
    if (!Number.isInteger(body.year)) throw httpError(400, "year must be a whole number");
    updates.year = body.year;
  }
  if (body.season !== undefined) {
    if (isMissing(body.season)) throw httpError(400, "season cannot be empty");
    if (!SEASONS.includes(body.season)) throw httpError(400, `season must be one of ${SEASONS.join(", ")}`);
    updates.season = body.season;
  }
  // A date can be changed but not cleared: every term keeps all six dates.
  for (const field of TERM_DATE_FIELDS) {
    const value = body[field];
    if (value === undefined) continue;
    if (isMissing(value)) throw httpError(400, `${field} cannot be empty`);
    if (typeof value !== "string") throw httpError(400, `${field} must be an ISO 8601 date string`);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw httpError(400, `${field} is not a valid date`);
    updates[field] = toTermDay(date);
  }

  const term = await AcademicTerm.findById(id);
  if (!term) throw httpError(404, "Academic term not found");

  // The order rules apply to the dates the term will have after this update (stored values + the ones sent).
  const merged = { ...term.toObject(), ...updates };
  for (const field of TERM_DATE_FIELDS) {
    if (!merged[field]) throw httpError(400, `${field} is required`);
  }
  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, normalSwapDeadline } = merged;
  if (termStart >= termEnd) throw httpError(400, "termEnd must be after termStart");
  if (teachingStart < termStart) throw httpError(400, "teachingStart must be on or after termStart");
  if (teachingEnd > termEnd) throw httpError(400, "teachingEnd must be on or before termEnd");
  if (teachingStart >= teachingEnd) throw httpError(400, "teachingEnd must be after teachingStart");
  if (advisingDeadline < termStart || advisingDeadline > termEnd) {
    throw httpError(400, "advisingDeadline must fall within the term (termStart to termEnd)");
  }
  if (normalSwapDeadline < termStart || normalSwapDeadline > termEnd) {
    throw httpError(400, "normalSwapDeadline must fall within the term (termStart to termEnd)");
  }

  // One term per year + season: a renamed term must not collide with another one.
  if (updates.year !== undefined || updates.season !== undefined) {
    const clash = await AcademicTerm.findOne({ _id: { $ne: term._id }, year: merged.year, season: merged.season }).lean();
    if (clash) throw httpError(409, `The ${merged.season} ${merged.year} term already exists`);
  }

  term.set(updates);
  await term.save();

  res.json({ success: true, data: term, error: null });
}

module.exports = {
  createTerm,
  listTerms,
  updateTerm,
};
