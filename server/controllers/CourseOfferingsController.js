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
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");

// Handlers throw; ErrorHandlerMiddleware.js turns err.statusCode into the HTTP response.
function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const COURSE_FIELDS = "courseCode courseName creditHours courseType";

// req 27: Advising statuses that are still editable drafts. A schedule in any
// other status counts as "active or processed" and blocks unpublishing.
// TEAM DECISION: confirm this list with the Scrum Master.
const EDITABLE_ADVISING_STATUSES = ["Not Started", "Draft", "Reopened"];

// POST /api/courseOfferings — req 22 — Create an offering with its slots for one term.
async function createOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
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
async function duplicateOfferings(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/courseOfferings/:id — req 25 — Update an offering or one of its slots; must not create a clash or drop capacity below assignedCount.
async function updateOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/courseOfferings/:id — req 26 — Delete an offering/slot; blocked while students are assigned.
async function deleteOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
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
  getOffering,
  duplicateOfferings,
  updateOffering,
  deleteOffering,
  setPublicationStatus,
};
