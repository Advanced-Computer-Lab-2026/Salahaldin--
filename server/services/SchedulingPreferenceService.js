/** Replace one student's preferences for one term (req 57). */
const SchedulingPreference = require("../models/SchedulingPreference");

function fail(message) { throw Object.assign(new Error(message), { statusCode: 409 }); }

// Egypt has stayed on EET (UTC+2) year-round since its 2023 DST trial ended, so a fixed
// offset is correct here — no IANA timezone database needed for this one calculation.
const CAIRO_UTC_OFFSET_MS = 2 * 60 * 60 * 1000;

// Terms store a deadline as midnight UTC of that calendar date (see AcademicTerm.js). The
// advising deadline is open through the END of that date in Cairo time, not from the instant
// the UTC-midnight timestamp is reached (which is 2am Cairo time on the deadline day itself).
function endOfDeadlineDayCairo(deadlineUtcMidnight) {
  return deadlineUtcMidnight + 24 * 60 * 60 * 1000 - CAIRO_UTC_OFFSET_MS - 1;
}

function checkDeadline(deadline) {
  const timestamp = deadline == null ? NaN : new Date(deadline).getTime();
  if (!Number.isFinite(timestamp)) fail("The selected term has no valid advising deadline");
  if (Date.now() > endOfDeadlineDayCairo(timestamp)) fail("The advising deadline has passed");
}

async function replaceForTerm(filter, data, deadline, projection) {
  checkDeadline(deadline);
  const existing = await SchedulingPreference.find(filter).select("_id").limit(2).lean();
  if (existing.length > 1) fail("Duplicate preferences exist for this student and term; resolve them before continuing");
  try {
    await SchedulingPreference.init();
    // init() alone does not guarantee an index when automatic index creation is disabled.
    const indexes = await SchedulingPreference.listIndexes();
    if (!indexes.some(({ key, unique, partialFilterExpression, sparse }) => unique && !partialFilterExpression && !sparse
      && key.student === 1 && key.academicTerm === 1 && Object.keys(key).length === 2)) {
      fail("The student/term unique preference index must be installed before submission");
    }
    checkDeadline(deadline);
    return await SchedulingPreference.findOneAndUpdate(filter, { $set: data, $setOnInsert: filter }, {
      upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true,
    }).select(projection).lean();
  } catch (error) {
    if (error.code === 11000) {
      fail("Preference uniqueness conflict: retry the submission; existing duplicate records require owner resolution");
    }
    throw error;
  }
}

module.exports = { replaceForTerm };
