/**
 * services/FriendScheduleService.js
 *
 * Friends' timetables (Sprint 3, new requirement): a student sees a friend's whole weekly timetable and compares it
 * with their own side by side, with the classes they share.
 *
 * What a friend sees is exactly the timetable that student can see of their own (ScheduleViewService, req 31): a
 * Normal Student's assigned schedule, and an Advising Student's schedule once it is shown to them (never a draft that
 * is still hidden from the student). Only the timetable is shared: courses, sessions, credit hours and the group of a
 * Normal Student. Nothing else, so for example whether a course is mandatory (it would show a failed course), the
 * workflow status, the bachelor project and the review dates stay private.
 */

const mongoose = require("mongoose");
const Friendship = require("../models/Friendship");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const ScheduleViewService = require("./ScheduleViewService");
const WorkflowStatusService = require("./WorkflowStatusService");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const KIND_OF = { NormalStudent: "normal", AdvisingStudent: "advising" };
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"]; // the GUC week
// The GUC's five daily slots, used to work out the periods two students are both free.
const PERIODS = [["08:15", "09:45"], ["10:00", "11:30"], ["11:45", "13:15"], ["13:45", "15:15"], ["15:45", "17:15"]];
const NO_SCHEDULE = "has no timetable to show for this term yet.";

/**
 * The friend `friendId` of `me`, or 404: an accepted friendship with an active student. Anyone else (not a friend, a
 * pending request, a deactivated or unknown account) answers the same 404, so nothing is revealed.
 */
async function readFriend(me, friendId) {
  if (typeof friendId !== "string" || !mongoose.isObjectIdOrHexString(friendId)) throw httpError(400, "Invalid friend id");
  if (String(friendId).toLowerCase() === String(me._id)) throw httpError(400, "That is you, not a friend.");
  const friendship = await Friendship.exists({ pairKey: Friendship.pairKeyOf(me._id, friendId.toLowerCase()), status: "Accepted" });
  const friend = friendship && (await User.findById(friendId).select("fullName studentId role isActive major currentSemester").lean());
  if (!friend || friend.isActive === false || !KIND_OF[friend.role]) throw httpError(404, "Friend not found");
  return friend;
}

// The term asked for (400 bad id, 404 unknown), or the current one.
async function readTerm(academicTermId) {
  if (academicTermId === undefined) {
    const current = await WorkflowStatusService.getCurrentTerm();
    if (!current) throw httpError(404, "No academic term is available");
    return current;
  }
  if (typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) throw httpError(400, "Invalid academicTermId");
  const term = await AcademicTerm.findById(academicTermId).select("year season termStart").lean();
  if (!term) throw httpError(404, "Academic term not found");
  return term;
}

/**
 * `student`'s timetable in `term`, as they see it themselves, trimmed to what friends may see; null when they have
 * none they could see (no schedule, or an Advising Student's schedule still hidden from them).
 */
async function timetableOf(student, term) {
  let view;
  try {
    view = await ScheduleViewService.getWeeklySchedule({
      viewer: { _id: student._id, role: student.role },
      studentId: String(student._id),
      academicTermId: String(term._id),
      kind: KIND_OF[student.role],
    });
  } catch (error) {
    if (error.statusCode === 404) return null;
    throw error;
  }
  return {
    student: { _id: student._id, fullName: student.fullName, studentId: student.studentId ?? null },
    groupNumber: view.groupNumber ?? null, // Normal Students only
    isFinal: view.isFinal === true, // processed / assigned, so it won't change any more
    courses: view.courses.map((c) => ({
      course: { _id: c.course._id, courseCode: c.course.courseCode, courseName: c.course.courseName, creditHours: c.course.creditHours },
      slots: c.slots,
    })),
    totalCreditHours: view.totalCreditHours,
    weekly: view.weekly,
  };
}

const sessionsOf = (timetable) => (timetable ? timetable.courses.flatMap((c) => c.slots.map((s) => ({ ...s, courseCode: c.course.courseCode, courseName: c.course.courseName }))) : []);
const byDayAndTime = (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || String(a.startTime).localeCompare(String(b.startTime));
const overlaps = (s, day, start, end) => s.day === day && s.startTime < end && start < s.endTime;

/**
 * What two timetables share:
 *   classes: the very same sessions (same slot: course, type, group, day, time and room), by day and time;
 *   courses: the courses both take, each with whether every session is the same (sameGroups) and how many are;
 *   freePeriods: per day, the GUC periods neither has a session in; daysOffTogether: days neither has any session.
 */
function compare(mine, theirs) {
  const my = sessionsOf(mine), their = sessionsOf(theirs);
  const theirSlotIds = new Set(their.map((s) => String(s.slotId)));
  const classes = my.filter((s) => theirSlotIds.has(String(s.slotId))).sort(byDayAndTime)
    .map(({ slotId, courseCode, courseName, type, groupNumber, day, startTime, endTime, room }) => ({ slotId, courseCode, courseName, type, groupNumber, day, startTime, endTime, room }));

  const theirCourses = new Map((theirs?.courses || []).map((c) => [c.course.courseCode, c]));
  const courses = (mine?.courses || [])
    .filter((c) => theirCourses.has(c.course.courseCode))
    .map((c) => {
      const other = theirCourses.get(c.course.courseCode);
      const mineIds = c.slots.map((s) => String(s.slotId)).sort(), theirIds = other.slots.map((s) => String(s.slotId)).sort();
      const shared = mineIds.filter((id) => theirIds.includes(id)).length;
      return { course: c.course, sameGroups: mineIds.length > 0 && mineIds.join() === theirIds.join(), sharedSessions: shared };
    })
    .sort((a, b) => a.course.courseCode.localeCompare(b.course.courseCode));

  const everyone = [...my, ...their];
  const freePeriods = DAYS.map((day) => ({
    day,
    periods: PERIODS.filter(([start, end]) => !everyone.some((s) => overlaps(s, day, start, end))).map(([startTime, endTime]) => ({ startTime, endTime })),
  }));
  const daysOffTogether = DAYS.filter((day) => !everyone.some((s) => s.day === day));
  return { classes, courses, freePeriods, daysOffTogether };
}

module.exports = { readFriend, readTerm, timetableOf, compare, NO_SCHEDULE, PERIODS };
