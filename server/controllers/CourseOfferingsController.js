/**
 * controllers/CourseOfferingsController.js
 *
 * Request handlers for the `courseOfferings` resource: Course offerings +
 * their lecture/tutorial/lab slots (req 22-27). Each handler is wired to its
 * method, path and role guard in routes/CourseOfferingsRoutes.js, mounted at
 * /api/courseOfferings.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const CourseOffering = require("../models/CourseOffering");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const { readSlot, findGroupProblems, findClashesWithin, findRoomClashesInTerm } = require("../services/OfferingSlotsService");
const { planOfferingUpdate } = require("../services/OfferingUpdateService");
const { assertCanDeleteOffering, assertCanDeleteSlot } = require("../services/OfferingDeleteService");
const { duplicateTermOfferings, findTermClashes } = require("../services/OfferingDuplicateService");

// Handlers throw; ErrorHandlerMiddleware.js turns err.statusCode into the HTTP response.
function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const COURSE_FIELDS = "courseCode courseName creditHours courseType";
const MAJORS = ["CS", "DMET"];
const MAX_SEMESTER = 10;
const MAX_INSTRUCTOR_LENGTH = 80;
const PUBLICATION_STATUSES = ["Published", "Unpublished"];
// Terms whose season must be one of the course's catalogue seasons. Summer is open to any course.
const SEASON_BOUND_TERMS = ["Winter", "Spring"];

// A regular course belongs to a Winter or a Spring term (its offeringSeason in the catalogue), so it
// can't be offered in the other one. German and English courses list both seasons in the catalogue,
// so they can be offered in either. Returns the problem, or null. Meant for req 22 and req 25/24 too.
function seasonProblem(course, term) {
  const seasons = course.offeringSeason || [];
  if (!SEASON_BOUND_TERMS.includes(term.season) || seasons.length === 0 || seasons.includes(term.season)) return null;
  return `${course.courseCode} is a ${seasons.join(" and ")} course in the catalogue, so it can't be offered in a ${term.season} term. If that changed, update the course's offering seasons first (req 20).`;
}

// req 24: a number that orders terms in time, for "is the source term before the target term?".
// Uses termStart; a term without one falls back to the academic year (Winter Y, then Spring and
// Summer Y+1), so Winter 2025 < Spring 2026 < Summer 2026 < Winter 2026.
const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 };
function termOrder(term) {
  if (term.termStart) return new Date(term.termStart).getTime();
  const academicYear = term.season === "Winter" ? term.year : term.year - 1;
  return Date.UTC(academicYear, 8 + SEASON_ORDER[term.season] * 4, 1);
}

// req 27: Advising statuses that are still editable drafts. A schedule in any
// other status counts as "active or processed" and blocks unpublishing.
// TEAM DECISION: confirm this list with the Scrum Master.
const EDITABLE_ADVISING_STATUSES = ["Not Started", "Draft", "Reopened"];

// POST /api/courseOfferings — req 22 — Create an offering with its slots for one term.
// Body: { course, academicTerm, instructors: [String] (at least one), publicationStatus: "Unpublished" (default) | "Published",
//         eligibleGroups: [{ major: "CS" | "DMET", semester: 1-10 }] (at least one),
//         slots: [{ type: "Lecture" | "Tutorial" | "Lab", groupNumber, lectureGroup, eligibleGroups, day, startTime, endTime, room, maxCapacity }] (at least one) }
// groupNumber: a lecture's group (L002 -> 2), or a tutorial's / lab's number (T023 / P023 -> 23).
// lectureGroup (tutorials and labs, when the course has lectures): the group whose lectures its students
// attend (tutorial 23 -> group 2). eligibleGroups (lectures): which of the offering's eligible groups attend that
// lecture group (defaults to the offering's only eligible group; every eligible group needs a lecture group).
// A tutorial or lab can't overlap its group's lectures, and tutorial N and
// lab N (the same students) can't overlap each other.
// One group may meet more than once a week, so several slots may share a type and number.
// The server sets assignedCount 0 and remainingCapacity = maxCapacity on every slot.
// 201 -> the offering (same shape as GET /:id). 400 -> every problem in the body in one message.
// 409 -> the course is already offered in that term, or a room is already used at that time by another offering.
async function createOffering(req, res) {
  const body = req.body || {};
  const problems = [];

  let course = null;
  if (!mongoose.isValidObjectId(body.course)) {
    problems.push("course must be a valid course id.");
  } else {
    course = await Course.findById(body.course).select("courseCode facultyMajor offeringSeason").lean();
    if (!course) problems.push("That course is not in the catalogue.");
  }
  const code = course ? course.courseCode : "The offering";

  let term = null;
  if (!mongoose.isValidObjectId(body.academicTerm)) {
    problems.push("academicTerm must be a valid academic term id.");
  } else {
    term = await AcademicTerm.findById(body.academicTerm).select("year season").lean();
    if (!term) problems.push("That academic term does not exist.");
  }

  if (course && term) {
    const wrongSeason = seasonProblem(course, term);
    if (wrongSeason) problems.push(wrongSeason);
  }

  // Instructors: a list of names (a comma-separated string is accepted too). Plain text, no accounts.
  const rawInstructors = Array.isArray(body.instructors)
    ? body.instructors
    : typeof body.instructors === "string"
      ? body.instructors.split(",")
      : [];
  const instructors = [
    ...new Set(rawInstructors.filter((n) => typeof n === "string").map((n) => n.trim().replace(/\s+/g, " ")).filter(Boolean)),
  ];
  if (instructors.length === 0) problems.push("instructors must list at least one assigned instructor.");
  else if (instructors.some((n) => n.length > MAX_INSTRUCTOR_LENGTH)) {
    problems.push(`Each instructor name must be at most ${MAX_INSTRUCTOR_LENGTH} characters.`);
  }

  const publicationStatus = body.publicationStatus === undefined || body.publicationStatus === "" ? "Unpublished" : body.publicationStatus;
  if (!PUBLICATION_STATUSES.includes(publicationStatus)) problems.push("publicationStatus must be Published or Unpublished.");

  // Eligible groups: which majors and semesters may take this offering. A major must be one of the
  // course's majors in the catalogue (the curriculum), e.g. a CS-only course can't be opened to DMET.
  const rawGroups = Array.isArray(body.eligibleGroups) ? body.eligibleGroups : [];
  if (rawGroups.length === 0) problems.push('eligibleGroups must list at least one major and semester, e.g. { "major": "CS", "semester": 5 }.');
  const eligibleGroups = [];
  rawGroups.forEach((group, index) => {
    const at = `Eligible group ${index + 1}`;
    const major = typeof group?.major === "string" ? group.major.trim().toUpperCase() : "";
    const semester = Number(group?.semester);
    if (!MAJORS.includes(major)) {
      problems.push(`${at}: major must be ${MAJORS.join(" or ")}.`);
      return;
    }
    if (!(Number.isInteger(semester) && semester >= 1 && semester <= MAX_SEMESTER)) {
      problems.push(`${at}: semester must be a whole number from 1 to ${MAX_SEMESTER}.`);
      return;
    }
    if (eligibleGroups.some((g) => g.major === major && g.semester === semester)) {
      problems.push(`${major} semester ${semester} is listed twice in eligibleGroups.`);
      return;
    }
    if (course && (course.facultyMajor || []).length > 0 && !course.facultyMajor.includes(major)) {
      problems.push(`${code} is not a ${major} course in the catalogue (its majors: ${course.facultyMajor.join(", ")}). Add ${major} to the course first (req 20).`);
      return;
    }
    eligibleGroups.push({ major, semester });
  });

  // Slots: every weekly lecture, tutorial and lab session.
  const rawSlots = Array.isArray(body.slots) ? body.slots : [];
  if (rawSlots.length === 0) problems.push("slots must list at least one lecture, tutorial or lab session.");
  const slots = rawSlots.map((slot, index) => readSlot(slot, `Slot ${index + 1}`, problems)).filter(Boolean);
  if (slots.length === rawSlots.length) problems.push(...findGroupProblems(slots, code, eligibleGroups), ...findClashesWithin(slots, code));

  if (problems.length > 0) throw httpError(400, problems.join(" "));

  // One offering per course per term.
  const termLabel = `${term.season} ${term.year}`;
  const existing = await CourseOffering.findOne({ course: course._id, academicTerm: term._id }).select("_id").lean();
  if (existing) throw httpError(409, `${code} is already offered in ${termLabel}. Update that offering instead (req 25).`);

  // A room can't hold two sessions at once across the whole term.
  const roomClashes = await findRoomClashesInTerm(term._id, slots);
  if (roomClashes.length > 0) throw httpError(409, roomClashes.join(" "));

  let offering;
  try {
    offering = await CourseOffering.create({
      course: course._id,
      academicTerm: term._id,
      instructors,
      eligibleGroups,
      publicationStatus,
      slots: slots.map((slot) => ({ ...slot, assignedCount: 0, remainingCapacity: slot.maxCapacity })),
    });
  } catch (error) {
    // Two creates at the same moment: the one-offering-per-course-per-term index keeps only the first.
    if (error?.code === 11000) throw httpError(409, `${code} is already offered in ${termLabel}. Update that offering instead (req 25).`);
    throw error;
  }

  const created = await CourseOffering.findById(offering._id)
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();
  res.status(201).json({ success: true, data: created, error: null });
}

// GET /api/courseOfferings — req 23 — List offerings for a term.
// Query: ?academicTerm=<id>  OR  ?year=2026&season=Winter
// Optional: &course=<id>, &publicationStatus=Published|Unpublished (Administrator only)
async function listOfferings(req, res) {
  const { academicTerm, year, season, course, publicationStatus } = req.query;
  const isAdmin = req.user.role === "Administrator";
  const filter = {};

  // 1) Resolve the term (required)
  if (academicTerm) {
    if (!mongoose.isValidObjectId(academicTerm)) {
      throw httpError(400, "Invalid academicTerm id");
    }
    filter.academicTerm = academicTerm;
  } else if (year && season) {
    const yearNum = Number(year);
    if (!Number.isInteger(yearNum)) throw httpError(400, "year must be an integer");
    const term = await AcademicTerm.findOne({ year: yearNum, season });
    if (!term) throw httpError(404, "Academic term not found");
    filter.academicTerm = term._id;
  } else {
    throw httpError(400, "Provide academicTerm, or both year and season");
  }

  // 2) Optional filters
  if (course) {
    if (!mongoose.isValidObjectId(course)) throw httpError(400, "Invalid course id");
    filter.course = course;
  }

  // Only published offerings are visible outside the Administrator role
  // (req 27: unpublished offerings must not appear in schedule creation etc.)
  if (!isAdmin) {
    filter.publicationStatus = "Published";
  } else if (publicationStatus) {
    if (!["Published", "Unpublished"].includes(publicationStatus)) {
      throw httpError(400, "publicationStatus must be Published or Unpublished");
    }
    filter.publicationStatus = publicationStatus;
  }

  const offerings = await CourseOffering.find(filter)
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();

  // Rows include their slots: the Offerings page shows a slot summary and seats left per row
  // (contract in client/src/services/offeringsApi.js). GET /:id returns the same shape for one offering.
  const data = offerings
    .map((o) => ({
      _id: o._id,
      course: o.course,
      academicTerm: o.academicTerm,
      instructors: o.instructors,
      eligibleGroups: o.eligibleGroups,
      publicationStatus: o.publicationStatus,
      slots: o.slots || [],
    }))
    .sort((a, b) =>
      String(a.course?.courseCode || "").localeCompare(String(b.course?.courseCode || ""))
    );

  res.status(200).json({ success: true, data, error: null });
}

// GET /api/courseOfferings/clashes?academicTerm=<id> — req 24/25 — Room and instructor clashes between a term's offerings.
// 200 -> [{ type: "Room" | "Instructor", offering, courseCode, withOffering, withCourseCode, message }]
// 400 -> missing or invalid academicTerm. 404 -> unknown term.
async function listClashes(req, res) {
  const { academicTerm } = req.query;
  if (!mongoose.isValidObjectId(academicTerm)) throw httpError(400, "Provide a valid academicTerm id");
  const term = await AcademicTerm.exists({ _id: academicTerm });
  if (!term) throw httpError(404, "Academic term not found");
  const data = await findTermClashes(academicTerm);
  res.status(200).json({ success: true, data, error: null });
}

// GET /api/courseOfferings/:id — req 23 — Full offering detail incl. all slots.
async function getOffering(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid offering id");

  const offering = await CourseOffering.findById(id)
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();

  // Non-admins get 404 (not 403) for unpublished offerings so existence isn't leaked
  if (!offering || (req.user.role !== "Administrator" && offering.publicationStatus !== "Published")) {
    throw httpError(404, "Course offering not found");
  }

  // Each slot already stores type, groupNumber, day, startTime, endTime, room,
  // maxCapacity, assignedCount and remainingCapacity (see models/CourseOffering.js)
  res.status(200).json({ success: true, data: offering, error: null });
}

// POST /api/courseOfferings/duplicate — req 24 — Copy offerings from a source term into a target term as unpublished drafts (never copy enrollment/capacity/history).
// Body: { sourceYear: 2025, sourceSeason: "Winter" | "Spring" | "Summer", targetTerm: <academic term id> }
// Copies the course, instructors, eligible groups and every slot (day, times, room, maxCapacity) of each
// offering; each copy is Unpublished with assignedCount 0 and remainingCapacity = maxCapacity.
// A course already offered in the target term is skipped, not overwritten. Room and instructor clashes
// are reported in conflicts for the admin to fix (req 25); they don't stop the copy.
// The rules live in services/OfferingDuplicateService.js.
// 201 -> { sourceTerm, targetTerm, created: [offerings, same shape as GET /:id], skipped: [{ course, courseCode, reason }],
//          conflicts: [{ type: "Room" | "Instructor", courseCode, withCourseCode, message }] }
// 400 -> invalid body, or the source term is not before the target term (same term included).
// 404 -> unknown source or target term, or the source term has no offerings.
async function duplicateOfferings(req, res) {
  const body = req.body || {};
  const problems = [];

  // A missing or empty sourceYear must not turn into 0 (Number("") and Number(null) are 0).
  const yearGiven = typeof body.sourceYear === "number" || (typeof body.sourceYear === "string" && body.sourceYear.trim() !== "");
  const sourceYear = yearGiven ? Number(body.sourceYear) : NaN;
  if (!Number.isInteger(sourceYear)) problems.push("sourceYear must be a whole number, e.g. 2025.");
  const sourceSeason = ["Winter", "Spring", "Summer"].find((s) => s.toLowerCase() === String(body.sourceSeason ?? "").trim().toLowerCase());
  if (!sourceSeason) problems.push("sourceSeason must be Winter, Spring or Summer.");
  if (!mongoose.isValidObjectId(body.targetTerm)) problems.push("targetTerm must be a valid academic term id.");
  if (problems.length > 0) throw httpError(400, problems.join(" "));

  const [sourceTerm, targetTerm] = await Promise.all([
    AcademicTerm.findOne({ year: sourceYear, season: sourceSeason }).select("year season termStart").lean(),
    AcademicTerm.findById(body.targetTerm).select("year season termStart").lean(),
  ]);
  if (!sourceTerm) throw httpError(404, `There is no ${sourceSeason} ${sourceYear} term to copy from.`);
  if (!targetTerm) throw httpError(404, "The target academic term does not exist.");
  if (String(sourceTerm._id) === String(targetTerm._id)) {
    throw httpError(400, "The source and target terms are the same. Choose a different target term.");
  }
  // req 24 copies from a PREVIOUS term, so the source must start before the target.
  if (termOrder(sourceTerm) >= termOrder(targetTerm)) {
    throw httpError(
      400,
      `${sourceTerm.season} ${sourceTerm.year} is not before ${targetTerm.season} ${targetTerm.year}. Copy from a previous term into a later one.`
    );
  }

  const sourceCount = await CourseOffering.countDocuments({ academicTerm: sourceTerm._id });
  if (sourceCount === 0) throw httpError(404, `${sourceSeason} ${sourceYear} has no course offerings to copy.`);

  const { created, skipped, conflicts } = await duplicateTermOfferings(sourceTerm, targetTerm);

  const offerings = await CourseOffering.find({ _id: { $in: created } })
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();
  offerings.sort((a, b) => String(a.course?.courseCode || "").localeCompare(String(b.course?.courseCode || "")));

  res.status(201).json({
    success: true,
    data: { sourceTerm, targetTerm, created: offerings, skipped, conflicts },
    error: null,
  });
}

// PATCH /api/courseOfferings/:id — req 25 — Update an offering or one of its slots; must not create a clash or drop capacity below assignedCount.
// Body (every key optional, at least one required; the rules live in services/OfferingUpdateService.js):
//   { instructors: [String], eligibleGroups: [{ major, semester }],
//     slots: [ { _id, groupNumber?, day?, startTime?, endTime?, room?, maxCapacity? },   // edit an existing slot (keeps its _id)
//              { type, groupNumber, day, startTime, endTime, room, maxCapacity } ] }     // no _id: add a new slot
// course, academicTerm and publicationStatus can't be changed here (publish has its own endpoint).
// 200 -> the updated offering (same shape as GET /:id) plus warnings: [String]. 400 -> every problem in the body in one message.
// 404 -> unknown offering or slot. 409 -> capacity below assignedCount, a room used by another offering,
// or a clash with another session in a student schedule or standard schedule template that uses the slot.
async function updateOffering(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid offering id");

  const offering = await CourseOffering.findById(id).lean();
  if (!offering) throw httpError(404, "Course offering not found");
  const course = await Course.findById(offering.course).select("courseCode facultyMajor").lean();

  // Validates everything and returns the guarded update, or null when nothing would change.
  const plan = await planOfferingUpdate(offering, course, req.body);

  if (plan) {
    const result = await CourseOffering.updateOne(plan.filter, plan.update);
    if (result.matchedCount === 0) {
      throw httpError(409, "This offering was changed by someone else while you were editing. Reload it and try again.");
    }
    // New sessions of a group that a template uses join that template (req 28: every session of its groups).
    for (const add of plan.templateAdds) {
      await StandardScheduleTemplate.updateOne(
        { _id: add.templateId, "courses.offering": add.offeringId },
        { $push: { "courses.$.slots": { slotId: add.slotId, type: add.type } } }
      );
    }
  }

  const updated = await CourseOffering.findById(id)
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();
  // warnings: what the admin still has to do (e.g. assign a group's students again to give them a new session).
  res.status(200).json({ success: true, data: { ...updated, warnings: plan?.warnings || [] }, error: null });
}

// DELETE /api/courseOfferings/:id — req 26 — Delete an offering/slot; blocked while students are assigned.
//   DELETE /api/courseOfferings/:id                  deletes the whole offering -> 200 { _id, deleted: true }
//   DELETE /api/courseOfferings/:id?slotId=<slotId>  deletes that one slot      -> 200 the updated offering (same shape as GET /:id)
// 400 -> invalid id. 404 -> unknown offering or slot.
// 409 -> students are still assigned (a slot's assignedCount is above 0, or a student schedule or standard
//        schedule template still uses it), the last slot of an offering, or it changed while deleting.
// The rules live in services/OfferingDeleteService.js.
async function deleteOffering(req, res) {
  const { id } = req.params;
  const { slotId } = req.query;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid offering id");
  if (slotId !== undefined && !(typeof slotId === "string" && mongoose.isValidObjectId(slotId))) {
    throw httpError(400, "slotId must be the id of one slot of this offering.");
  }

  const offering = await CourseOffering.findById(id).lean();
  if (!offering) throw httpError(404, "Course offering not found");
  const course = await Course.findById(offering.course).select("courseCode").lean();
  const code = course ? course.courseCode : "The offering";

  // ----- the whole offering -----
  if (slotId === undefined) {
    await assertCanDeleteOffering(offering, code);

    // Only delete while no seat has been taken since it was read.
    const result = await CourseOffering.deleteOne({
      _id: id,
      slots: { $not: { $elemMatch: { assignedCount: { $gt: 0 } } } },
    });
    if (result.deletedCount === 0) {
      throw httpError(409, "This offering was changed by someone else while you were deleting it. Reload it and try again.");
    }
    return res.status(200).json({ success: true, data: { _id: offering._id, deleted: true }, error: null });
  }

  // ----- one slot -----
  const slot = (offering.slots || []).find((s) => String(s._id) === slotId.toLowerCase());
  if (!slot) throw httpError(404, `Slot ${slotId} does not belong to this offering.`);
  await assertCanDeleteSlot(offering, slot, code);

  // Only delete while the slot still has no students and is not the last one.
  const result = await CourseOffering.updateOne(
    { _id: id, "slots.1": { $exists: true }, slots: { $elemMatch: { _id: slot._id, assignedCount: 0 } } },
    { $pull: { slots: { _id: slot._id } } }
  );
  if (result.modifiedCount === 0) {
    throw httpError(409, "This offering was changed by someone else while you were deleting the slot. Reload it and try again.");
  }

  const updated = await CourseOffering.findById(id)
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();
  res.status(200).json({ success: true, data: updated, error: null });
}

// PATCH /api/courseOfferings/:id/publish — req 27 — Publish/unpublish; blocked if it would invalidate an active/processed schedule.
// Body: { "publicationStatus": "Published" | "Unpublished" }
// 200 -> the updated offering (same shape as GET /:id). Repeating the current status is a harmless 200.
// 409 -> unpublishing an offering that an active or processed schedule, or a standard schedule template, uses.
async function setPublicationStatus(req, res) {
  const { id } = req.params;
  const { publicationStatus } = req.body || {};

  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid offering id");
  if (!["Published", "Unpublished"].includes(publicationStatus)) {
    throw httpError(400, "publicationStatus must be Published or Unpublished");
  }

  const offering = await CourseOffering.findById(id).select("publicationStatus").lean();
  if (!offering) throw httpError(404, "Course offering not found");

  if (offering.publicationStatus !== publicationStatus) {
    if (publicationStatus === "Unpublished") {
      // Every Normal schedule is an assigned schedule; Advising schedules count
      // once they are past the editable draft states. Standard schedule templates
      // count too: normal students' schedules are created from them (req 30).
      const [normalCount, advisingCount, templateCount] = await Promise.all([
        NormalStudentSchedule.countDocuments({ "courses.offering": offering._id }),
        AdvisingStudentSchedule.countDocuments({
          "courses.offering": offering._id,
          status: { $nin: EDITABLE_ADVISING_STATUSES },
        }),
        StandardScheduleTemplate.countDocuments({ "courses.offering": offering._id }),
      ]);
      const uses = [
        normalCount > 0 && `${normalCount} normal student schedule(s)`,
        advisingCount > 0 && `${advisingCount} active or processed advising schedule(s)`,
        templateCount > 0 && `${templateCount} standard schedule template(s)`,
      ].filter(Boolean);
      if (uses.length > 0) {
        throw httpError(
          409,
          `Cannot unpublish: this offering is used by ${uses.join(", ")}. Remove it from those first.`
        );
      }
    }
    await CourseOffering.updateOne({ _id: id }, { publicationStatus });
  }

  const updated = await CourseOffering.findById(id)
    .populate("course", COURSE_FIELDS)
    .populate("academicTerm", "year season")
    .lean();

  res.status(200).json({ success: true, data: updated, error: null });
}

module.exports = {
  createOffering,
  listOfferings,
  listClashes,
  getOffering,
  duplicateOfferings,
  updateOffering,
  deleteOffering,
  setPublicationStatus,
};
