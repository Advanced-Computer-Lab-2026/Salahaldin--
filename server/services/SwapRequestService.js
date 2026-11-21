/**
 * services/SwapRequestService.js
 *
 * Shared rules for Normal Student whole-schedule swaps (req 34-39):
 *  - which other groups a student may swap with (req 34 lists them, req 35 checks a request against them);
 *  - the swap deadline;
 *  - a swap request as the API returns it.
 * Read-only: the controllers create and change requests.
 */

const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");

// The sorted, distinct course codes of a schedule or template whose courses[].course is populated.
const courseCodeSet = (doc) => [...new Set((doc.courses || []).map((c) => c.course?.courseCode).filter(Boolean))].sort();
const sameCodes = (a, b) => a.join("|") === b.join("|");

/**
 * The standard schedule groups (templates, req 28) a student may swap into, sorted by group number: the same term,
 * exactly the same course codes as the student's schedule (no extra and no missing subject), and not the student's
 * own group (req 34-37). The major does not matter: in semesters 1-4 CS and DMET take the same courses, so their
 * groups can swap; from semester 5 their courses differ, so the course codes keep them apart.
 * `schedule` must have courses[].course populated with courseCode.
 */
async function eligibleTemplates({ termId, schedule }) {
  const codes = courseCodeSet(schedule);
  const templates = await StandardScheduleTemplate.find({ academicTerm: termId })
    .populate("courses.course", "courseCode")
    .lean();
  return templates
    .filter((t) => t.groupNumber !== schedule.groupNumber && sameCodes(courseCodeSet(t), codes))
    .sort((a, b) => a.groupNumber - b.groupNumber);
}

/**
 * The students a new swap request concerns (req 117, "a swap request matching your group is open"): active Normal
 * Students of the same term whose schedule is in one of the desired groups and has exactly the same course codes,
 * i.e. the students who could complete it (req 36-37).
 */
async function matchingStudents({ termId, groupNumbers, courseCodes, excludeStudentId }) {
  const schedules = await NormalStudentSchedule.find({ academicTerm: termId, groupNumber: { $in: groupNumbers } })
    .populate("student", "role isActive")
    .populate("courses.course", "courseCode")
    .lean();
  return schedules
    .filter((s) => s.student && s.student.role === "NormalStudent" && s.student.isActive !== false)
    .filter((s) => String(s.student._id) !== String(excludeStudentId))
    .filter((s) => sameCodes(courseCodeSet(s), courseCodes))
    .map((s) => s.student._id);
}

// The swap deadline as a Cairo calendar day ("YYYY-MM-DD"), or null. The deadline day itself still counts.
const cairoDay = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(date);
function swapDeadline(term) {
  const time = term.normalSwapDeadline ? new Date(term.normalSwapDeadline).getTime() : NaN;
  if (!Number.isFinite(time)) return { day: null, passed: false, set: false };
  const day = cairoDay(new Date(time));
  return { day, passed: cairoDay(new Date()) > day, set: true };
}

const termLabel = (term) => (term ? `${term.season} ${term.year}` : null);

// A swap request as the API returns it (req 35, and later 36-39).
function requestView(request, term) {
  return {
    id: request._id,
    status: request.status,
    academicTerm: term ? { id: term._id, label: termLabel(term) } : null,
    groupNumberAtSubmission: request.groupNumberAtSubmission ?? null,
    courseCodeSet: request.courseCodeSet || [],
    desiredGroupNumbers: request.desiredGroupNumbers || [],
    completedGroupNumber: request.completedGroupNumber ?? null,
    submittedAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

module.exports = { courseCodeSet, sameCodes, eligibleTemplates, matchingStudents, swapDeadline, termLabel, requestView };
