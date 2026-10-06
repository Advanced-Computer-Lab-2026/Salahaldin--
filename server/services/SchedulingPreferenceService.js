/** Replace one student's preferences for one term (req 57). */
const SchedulingPreference = require("../models/SchedulingPreference");

function fail(message) { throw Object.assign(new Error(message), { statusCode: 409 }); }

function checkDeadline(deadline) {
  // TODO: awaiting tasks 16/17 — term owners must persist a valid advisingDeadline.
  const timestamp = deadline == null ? NaN : new Date(deadline).getTime();
  if (!Number.isFinite(timestamp)) fail("The selected term has no valid advising deadline");
  if (Date.now() >= timestamp) fail("The advising deadline has passed");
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
