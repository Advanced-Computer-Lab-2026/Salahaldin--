/**
 * services/TemplateViewService.js
 *
 * How a standard schedule template is shown (req 28-30, 34): its courses with every session, the total credit
 * hours, a Saturday-to-Friday weekly view and how many normal students are assigned to its group. Used by the
 * templates controller and by the whole-schedule swap view (req 34), so both show a group the same way.
 */

const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
// Required so Mongoose has these models registered for populate().
require("../models/AcademicTerm");
require("../models/Course");
require("../models/CourseOffering");
require("../models/User");

const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"];
const DAY_ORDER = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

// How many normal students are assigned to this template's group: their schedule (req 30) is in the
// same term with the same group number, and they are in the template's major and semester.
async function countAssignedStudents(template) {
  const schedules = await NormalStudentSchedule.find({ academicTerm: template.academicTerm, groupNumber: template.groupNumber })
    .select("student")
    .populate("student", "major currentSemester")
    .lean();
  return schedules.filter((s) => s.student && s.student.major === template.major && s.student.currentSemester === template.semester).length;
}

// The response shape: the template with each course's details, the full slot details, the total
// credit hours, a Saturday-to-Friday weekly view (like req 31) so the frontend can show it at once,
// and how many normal students are assigned to the group (req 30).
async function toTemplateView(templateId) {
  const template = await StandardScheduleTemplate.findById(templateId)
    .populate("academicTerm", "year season")
    .populate("courses.course", "courseCode courseName creditHours")
    .populate("courses.offering", "slots")
    .lean();

  const weekly = Object.fromEntries(DAY_ORDER.map((d) => [d, []]));
  let totalCreditHours = 0;
  const courses = template.courses.map((entry) => {
    const slots = entry.slots
      .map((ref) => (entry.offering?.slots || []).find((s) => String(s._id) === String(ref.slotId)))
      .filter(Boolean)
      .map((s) => ({ slotId: s._id, type: s.type, groupNumber: s.groupNumber, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room }))
      .sort((a, b) => SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type) || DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
    slots.forEach((slot) => (weekly[slot.day] ??= []).push({ courseCode: entry.course.courseCode, courseName: entry.course.courseName, ...slot }));
    totalCreditHours += entry.course.creditHours || 0;
    // The chosen group numbers, e.g. { lecture: 2, tutorial: 23, lab: null } for a course without labs.
    const groupOf = (type) => slots.find((s) => s.type === type)?.groupNumber ?? null;
    const groups = { lecture: groupOf("Lecture"), tutorial: groupOf("Tutorial"), lab: groupOf("Lab") };
    return { course: entry.course, offering: entry.offering?._id, groups, slots };
  });
  Object.values(weekly).forEach((list) => list.sort((a, b) => a.startTime.localeCompare(b.startTime)));

  return {
    _id: template._id,
    academicTerm: template.academicTerm,
    major: template.major,
    semester: template.semester,
    groupNumber: template.groupNumber,
    courses,
    totalCreditHours,
    weekly,
    assignedStudents: await countAssignedStudents({ ...template, academicTerm: template.academicTerm._id }),
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

module.exports = { toTemplateView, countAssignedStudents };
