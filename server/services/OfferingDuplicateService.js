/**
 * services/OfferingDuplicateService.js
 *
 * req 24: copy the course offerings of a previous Winter, Spring or Summer
 * term into an existing target term. Used by
 * CourseOfferingsController.duplicateOfferings.
 *
 * What is copied: the course, instructors, eligible major/semester groups and
 * every lecture, tutorial and lab slot (type, group numbers, the lecture's
 * eligible groups, day, times, room and maxCapacity).
 * What is not: slot ids, assignedCount (reset to 0), remainingCapacity
 * (recalculated as maxCapacity), the publication status (every copy is an
 * Unpublished draft), and anything that lives outside the offering (student
 * schedules, swap/change requests, templates, activity history), which keep
 * pointing at the source offering.
 *
 * A course already offered in the target term is skipped, never overwritten.
 * So is a Winter-only or Spring-only course copied into the other season
 * (the same rule as req 22). Room and instructor clashes in the target term
 * are flagged, not blocked: the admin fixes them in the drafts (req 25)
 * before publishing (req 27).
 */

const CourseOffering = require("../models/CourseOffering");
const { slotName } = require("./OfferingSlotsService");

const SEASON_BOUND_TERMS = ["Winter", "Spring"];

const termText = (term) => `${term.season} ${term.year}`;
const sameText = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
// "HH:MM" strings compare correctly as text, so two sessions overlap when each starts before the other ends.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const when = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime}`;

// Same rule as req 22: a Winter-only or Spring-only course can't be offered in the other season.
function seasonProblem(course, term) {
  const seasons = course.offeringSeason || [];
  if (!SEASON_BOUND_TERMS.includes(term.season) || seasons.length === 0 || seasons.includes(term.season)) return null;
  return `${course.courseCode} is a ${seasons.join(" and ")} course in the catalogue, so it can't be offered in a ${term.season} term.`;
}

// The new draft for the target term, built field by field so nothing else is carried over.
function copyOffering(source, targetTermId) {
  return {
    course: source.course._id,
    academicTerm: targetTermId,
    instructors: [...(source.instructors || [])],
    eligibleGroups: (source.eligibleGroups || []).map((g) => ({ major: g.major, semester: g.semester })),
    publicationStatus: "Unpublished",
    slots: (source.slots || []).map((s) => {
      const slot = {
        type: s.type,
        groupNumber: s.groupNumber,
        day: s.day,
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        maxCapacity: s.maxCapacity,
        assignedCount: 0,
        remainingCapacity: s.maxCapacity,
      };
      if (s.lectureGroup !== undefined && s.lectureGroup !== null) slot.lectureGroup = s.lectureGroup;
      if (Array.isArray(s.eligibleGroups) && s.eligibleGroups.length > 0) {
        slot.eligibleGroups = s.eligibleGroups.map((g) => ({ major: g.major, semester: g.semester }));
      }
      return slot;
    }),
  };
}

// Room and instructor clashes of each copy with the term's other offerings (those already there and
// the other copies). Each pair of offerings is reported once per kind, at its first clashing session.
function findConflicts(copies, existing) {
  const conflicts = [];
  const all = [...existing.map((o) => ({ ...o, isCopy: false })), ...copies.map((o) => ({ ...o, isCopy: true }))];

  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i];
      const b = all[j];
      if (!a.isCopy && !b.isCopy) continue; // clashes between existing offerings are not this request's business
      const copy = b.isCopy ? b : a;
      const other = copy === b ? a : b;

      let roomFound = false;
      let instructorFound = false;
      const shared = (copy.instructors || []).filter((n) => (other.instructors || []).some((m) => sameText(n, m)));

      for (const s of copy.slots || []) {
        for (const t of other.slots || []) {
          if (!overlaps(s, t)) continue;
          if (!roomFound && s.room && t.room && sameText(s.room, t.room)) {
            roomFound = true;
            conflicts.push({
              type: "Room",
              offering: copy._id,
              courseCode: copy.courseCode,
              withOffering: other._id,
              withCourseCode: other.courseCode,
              message: `Room ${s.room} is double-booked: ${copy.courseCode} ${slotName(s)} (${when(s)}) and ${other.courseCode} ${slotName(t)} (${when(t)}).`,
            });
          }
          if (!instructorFound && shared.length > 0) {
            instructorFound = true;
            conflicts.push({
              type: "Instructor",
              offering: copy._id,
              courseCode: copy.courseCode,
              withOffering: other._id,
              withCourseCode: other.courseCode,
              message: `${shared.join(", ")} would teach two sessions at once: ${copy.courseCode} ${slotName(s)} (${when(s)}) and ${other.courseCode} ${slotName(t)} (${when(t)}).`,
            });
          }
        }
      }
    }
  }
  return conflicts;
}

// Copies every offering of sourceTerm into targetTerm. Returns
// { created: [new offering ids], skipped: [{ course, courseCode, reason }], conflicts: [{ type, courseCode, withCourseCode, message }] }.
async function duplicateTermOfferings(sourceTerm, targetTerm) {
  const fields = "course instructors eligibleGroups slots";
  const [sources, existing] = await Promise.all([
    CourseOffering.find({ academicTerm: sourceTerm._id }).select(fields).populate("course", "courseCode offeringSeason").lean(),
    CourseOffering.find({ academicTerm: targetTerm._id }).select(fields).populate("course", "courseCode").lean(),
  ]);

  const offeredInTarget = new Set(existing.map((o) => String(o.course?._id || o.course)));
  const skipped = [];
  const copies = [];

  for (const source of sources) {
    if (!source.course) {
      skipped.push({ course: null, courseCode: null, reason: "Its course is no longer in the catalogue." });
      continue;
    }
    const { courseCode } = source.course;
    if (offeredInTarget.has(String(source.course._id))) {
      skipped.push({ course: source.course._id, courseCode, reason: `${courseCode} is already offered in ${termText(targetTerm)}; the existing offering was kept.` });
      continue;
    }
    const wrongSeason = seasonProblem(source.course, targetTerm);
    if (wrongSeason) {
      skipped.push({ course: source.course._id, courseCode, reason: wrongSeason });
      continue;
    }
    offeredInTarget.add(String(source.course._id));
    copies.push({ courseCode, ...copyOffering(source, targetTerm._id) });
  }

  const conflicts = findConflicts(
    copies,
    existing.map((o) => ({ ...o, courseCode: o.course?.courseCode || "another offering" }))
  );

  let inserted = [];
  if (copies.length > 0) {
    try {
      inserted = await CourseOffering.insertMany(copies.map(({ courseCode, ...doc }) => doc), { ordered: false });
    } catch (error) {
      // Two duplications at the same moment (a double click): the one-offering-per-course-per-term index
      // refuses the second copy of each course. Whatever this request did insert is kept; the rest is skipped.
      const writeErrors = error?.writeErrors || [];
      if (writeErrors.length === 0 || writeErrors.some((e) => (e.code ?? e.err?.code) !== 11000)) throw error;
      inserted = error.insertedDocs || [];
    }
  }
  const insertedCourses = new Set(inserted.map((o) => String(o.course)));
  for (const copy of copies) {
    if (!insertedCourses.has(String(copy.course))) {
      skipped.push({ course: copy.course, courseCode: copy.courseCode, reason: `${copy.courseCode} is already offered in ${termText(targetTerm)}; the existing offering was kept.` });
    }
  }
  return {
    created: inserted.map((o) => o._id),
    skipped,
    conflicts: conflicts.filter((c) => copies.some((copy) => copy.courseCode === c.courseCode && insertedCourses.has(String(copy.course)))),
  };
}

// Every room and instructor clash between the offerings of one term (the Clashes view on the Offerings page).
// Returns [{ type: "Room" | "Instructor", offering, courseCode, withOffering, withCourseCode, message }], one per
// pair of offerings and kind, at their first clashing session.
async function findTermClashes(academicTermId) {
  const offerings = await CourseOffering.find({ academicTerm: academicTermId })
    .select("course instructors slots")
    .populate("course", "courseCode")
    .lean();
  const list = offerings
    .map((o) => ({ ...o, courseCode: o.course?.courseCode || "another offering" }))
    .sort((a, b) => a.courseCode.localeCompare(b.courseCode, "en", { numeric: true }));
  return findConflicts(list, []);
}

module.exports = { duplicateTermOfferings, findTermClashes };
