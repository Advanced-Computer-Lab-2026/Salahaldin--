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
const PREFERENCE_FIELDS = "preferredDays avoidedDays preferredTimeRanges avoidedTimeRanges preferredGroups desiredDaysOff note updatedAt";

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// PUT /api/preferences/:studentId — req 57 — Submit or update — one document per student per term.
async function upsertPreferences(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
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
  // TODO: awaiting task 57 — submission must persist preferences for this student and term.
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
