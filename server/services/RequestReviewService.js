/**
 * services/RequestReviewService.js
 *
 * Shared rules for the Coordinator's review lists of advising requests,
 * starting with mandatory-course removal requests (req 65, 66).
 *
 * - readText: read one query parameter safely.
 * - matchingUserIds / matchingCourseIds: the ids a free-text search matches,
 *   so a list can be searched by student ID, advisor name or GUC email and
 *   course code without loading every document first (req 66).
 * - person / courseSummary: the fields every review list shows for a
 *   student, an advisor and a course.
 */

const User = require("../models/User");
const Course = require("../models/Course");

// The person fields every review list shows.
const PERSON_FIELDS = "fullName gucEmail studentId role major currentSemester";

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A query parameter as a trimmed string; "" and missing both mean "not set".
function readText(query, name) {
  const value = query[name];
  if (value === undefined) return "";
  if (typeof value !== "string") throw httpError(400, `Query parameter "${name}" must be a single value`);
  return value.trim();
}

// Users of the given roles whose student ID, full name or GUC email contains the search text.
async function matchingUserIds(search, roles, fields = ["studentId", "fullName", "gucEmail"]) {
  const pattern = new RegExp(escapeRegex(search), "i");
  const users = await User.find({ role: { $in: roles }, $or: fields.map((field) => ({ [field]: pattern })) })
    .select("_id")
    .lean();
  return users.map((user) => user._id);
}

// Courses whose code matches the search, ignoring spaces: "CSEN501", "csen 501" and "CSEN 501" all match.
async function matchingCourseIds(search) {
  const compact = search.replace(/\s+/g, "");
  if (!compact) return [];
  const pattern = new RegExp(compact.split("").map(escapeRegex).join("\\s*"), "i");
  const courses = await Course.find({ courseCode: pattern }).select("_id").lean();
  return courses.map((course) => course._id);
}

function person(user) {
  if (!user || !user._id) return null;
  return {
    id: user._id,
    fullName: user.fullName,
    gucEmail: user.gucEmail,
    ...(user.studentId !== undefined ? { studentId: user.studentId || null } : {}),
    ...(user.major !== undefined ? { major: user.major || null } : {}),
    ...(user.currentSemester !== undefined ? { currentSemester: user.currentSemester ?? null } : {}),
  };
}

function courseSummary(course) {
  if (!course || !course._id) return null;
  return {
    id: course._id,
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: course.creditHours ?? null,
    offeringSeason: course.offeringSeason || [],
  };
}

module.exports = {
  httpError,
  escapeRegex,
  readText,
  matchingUserIds,
  matchingCourseIds,
  PERSON_FIELDS,
  person,
  courseSummary,
};
