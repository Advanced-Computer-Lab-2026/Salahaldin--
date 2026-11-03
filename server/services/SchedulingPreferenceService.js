/** Replace one student's preferences for one term (req 57). */
const SchedulingPreference = require("../models/SchedulingPreference");

function fail(message) { throw Object.assign(new Error(message), { statusCode: 409 }); }

// Egypt has observed DST (Africa/Cairo switches between UTC+2 and UTC+3, late April to late
// October) every year since reinstating it in 2023 — a fixed offset is wrong for roughly half
// the year. Comparing calendar dates in the real IANA zone instead sidesteps the offset
// entirely and matches the frontend's own deadlineOpen (client/src/utils/academicTerms.js).
const cairoDateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });

// Terms store a deadline as midnight UTC of that calendar date (see AcademicTerm.js), so its
// own date in UTC is also its calendar date — "the deadline day" needs no conversion. The
// advising deadline is open through the end of that date in Cairo time; it's closed once
// today's Cairo calendar date is later than it.
function checkDeadline(deadline) {
  const timestamp = deadline == null ? NaN : new Date(deadline).getTime();
  if (!Number.isFinite(timestamp)) fail("The selected term has no valid advising deadline");
  const deadlineDay = new Date(timestamp).toISOString().slice(0, 10);
  const todayInCairo = cairoDateFormatter.format(new Date());
  if (todayInCairo > deadlineDay) fail("The advising deadline has passed");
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

// checkDeadline is shared with req 40 (slot-change requests close at the same advising deadline).
module.exports = { replaceForTerm, checkDeadline };
