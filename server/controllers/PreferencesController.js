/**
 * controllers/PreferencesController.js
 *
 * Request handlers for the `preferences` resource: Advising Student
 * scheduling preferences (req 57-58). Each handler is wired to its method,
 * path and role guard in routes/PreferencesRoutes.js, mounted at
 * /api/preferences.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const SchedulingPreference = require("../models/SchedulingPreference");
const SchedulingPreferenceService = require("../services/SchedulingPreferenceService");
const PREFERENCE_FIELDS = "preferredDays avoidedDays preferredTimeRanges avoidedTimeRanges preferredGroups desiredDaysOff note updatedAt";

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function validatePreferences(body) {
  const fields = ["preferredDays", "avoidedDays", "preferredTimeRanges", "avoidedTimeRanges", "preferredGroups", "desiredDaysOff", "note"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !fields.includes(key))) {
    fail(400, "Invalid preference fields");
  }
  const data = {};
  for (const field of fields.slice(0, 5)) {
    const values = body[field] === undefined ? [] : body[field];
    if (!Array.isArray(values)) fail(400, `${field} must be an array`);
    if (field === "preferredDays" || field === "avoidedDays") {
      if (values.some((v) => typeof v !== "string" || !v.trim())) fail(400, `${field} must contain nonempty day labels`);
      data[field] = values.map((v) => v.trim());
    } else if (field === "preferredGroups") {
      if (values.some((v) => !Number.isSafeInteger(v))) fail(400, "preferredGroups must contain integer group numbers");
      data[field] = [...values];
    } else {
      const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
      if (values.some((v) => !v || typeof v !== "object" || Array.isArray(v)
        || Object.keys(v).some((key) => !["start", "end"].includes(key))
        || typeof v.start !== "string" || typeof v.end !== "string"
        || !time.test(v.start) || !time.test(v.end) || v.start >= v.end)) {
        fail(400, `${field} requires same-day HH:mm ranges with start before end`);
      }
      data[field] = values.map(({ start, end }) => ({ start, end }));
    }
  }
  if (body.desiredDaysOff != null && (!Number.isSafeInteger(body.desiredDaysOff) || body.desiredDaysOff < 0)) fail(400, "desiredDaysOff must be a nonnegative integer or null");
  if (body.note !== undefined && typeof body.note !== "string") fail(400, "note must be a string");
  data.desiredDaysOff = body.desiredDaysOff ?? null;
  data.note = body.note ?? "";
  return data;
}

// PUT replaces all preference fields; omitted optional fields are cleared.
// PUT /api/preferences/:studentId — req 57 — Submit or update — one document per student per term.
async function upsertPreferences(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)
      || typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
    fail(400, "Valid studentId and explicit academicTermId are required");
  }
  if (req.user.role !== "AdvisingStudent" || String(req.user._id) !== studentId.toLowerCase()) {
    fail(403, "Not authorized to update these preferences");
  }
  const data = validatePreferences(req.body);
  const student = await User.findById(studentId).select("role").lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  const term = await AcademicTerm.findById(academicTermId).select("advisingDeadline").lean();
  if (!term) fail(404, "Academic term not found");
  const filter = { student: studentId, academicTerm: academicTermId };
  const preferences = await SchedulingPreferenceService.replaceForTerm(filter, data, term.advisingDeadline, PREFERENCE_FIELDS);
  res.json({ success: true, data: { studentId, academicTermId, preferences, priorityScope: "withinEachArray" }, error: null });
}

// GET /api/preferences/:studentId — req 58 — Advisor/Coordinator view while building the draft.
async function getPreferences(req, res) {
  const { studentId } = req.params;
  const { academicTermId } = req.query;
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)
      || typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
    fail(400, "Valid studentId and explicit academicTermId are required");
  }
  const own = req.user.role === "AdvisingStudent" && String(req.user._id) === studentId.toLowerCase();
  if (!own && !["Advisor", "Coordinator"].includes(req.user.role)) {
    fail(403, "Not authorized to access these preferences");
  }
  const student = await User.findById(studentId).select("role").lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  // Explicit selection avoids guessing the project's unresolved current-term policy.
  const term = await AcademicTerm.findById(academicTermId).select("_id").lean();
  if (!term) fail(404, "Academic term not found");
  const records = await SchedulingPreference.find({ student: studentId, academicTerm: academicTermId })
    .select(PREFERENCE_FIELDS).limit(2).lean();
  if (records.length > 1) {
    fail(409, "Duplicate preferences exist for this student and term; resolve them before continuing");
  }
  // TODO: awaiting tasks 62/74 — draft creation/editing owners consume this
  // read endpoint; null preferences must not prevent creating a schedule.
  res.json({
    success: true,
    data: { studentId, academicTermId, preferences: records[0] ?? null, priorityScope: "withinEachArray" },
    error: null,
  });
}

module.exports = {
  upsertPreferences,
  getPreferences,
};
