/**
 * controllers/InstructorsController.js
 *
 * Instructors (Sprint 3, new requirement): the signed-in instructor's weekly schedule, the tutorial and lab groups they
 * teach, and the students in each group. Wired in routes/InstructorsRoutes.js, mounted at /api/instructors, for the
 * Instructor role only. The rules (who teaches what, who is in a group) are in services/InstructorService.js.
 * An instructor is a Lecturer (lectures only) or a TA (tutorials and labs only): every answer is limited to their kind.
 * Office hours come later, with the booking requirement.
 */

const InstructorService = require("../services/InstructorService");

// GET /api/instructors/me/schedule?academicTermId=<id> — my sessions in the term (default: the current term).
// A Lecturer gets only lecture sessions, a TA only tutorials and labs.
// 200 -> { instructor: { _id, fullName, gucEmail, teachingRole }, academicTerm: { _id, year, season, label },
//          courses: [{ offeringId, course: { _id, courseCode, courseName, creditHours } }],
//          sessions: [{ offeringId, course, type: "Lecture" | "Tutorial" | "Lab", groupNumber, lectureGroup, slotId, day,
//                       startTime, endTime, room }] }   sessions by day then time.
// 400 invalid academicTermId · 404 unknown term.
async function getMySchedule(req, res) {
  const data = await InstructorService.schedule(req.user, req.query.academicTermId);
  res.json({ success: true, data, error: null });
}

// GET /api/instructors/me/groups?academicTermId=<id> — the tutorial and lab groups I teach in the term (a TA's; a
// Lecturer gets an empty list: their lecture groups are in the schedule, and open with the students endpoint).
// 200 -> { academicTerm, groups: [{ offeringId, course, type: "Tutorial" | "Lab", groupNumber, lectureGroup,
//          sessions: [{ slotId, day, startTime, endTime, room }], studentCount, maxCapacity }] }
// 400 invalid academicTermId · 404 unknown term.
async function getMyGroups(req, res) {
  const data = await InstructorService.groups(req.user, req.query.academicTermId);
  res.json({ success: true, data, error: null });
}

// GET /api/instructors/me/groups/:offeringId/:type/:groupNumber/students — the students in one of my groups.
// type: Lecture, Tutorial or Lab (any case). 200 -> { academicTerm, group: { offeringId, course, type, groupNumber,
//   lectureGroup, sessions, maxCapacity }, studentCount, students: [{ _id, fullName, studentId, gucEmail, major,
//   currentSemester, studentType: "Normal" | "Advising", scheduleStatus, isActive }] }   students by name.
// 400 bad offeringId, type or groupNumber · 404 not my offering (or unpublished, or missing) · 404 a kind of group I
// don't teach (a Lecturer asking for a tutorial, a TA for a lecture) · 404 no such group.
async function getGroupStudents(req, res) {
  const { offeringId, type, groupNumber } = req.params;
  const data = await InstructorService.groupStudents(req.user, offeringId, type, groupNumber);
  res.json({ success: true, data, error: null });
}

module.exports = { getMySchedule, getMyGroups, getGroupStudents };
