/** Read stored schedules without assigning, processing, reopening, or allocating seats. */
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");

function fail(statusCode, message) { throw Object.assign(new Error(message), { statusCode }); }

async function readForTerm(studentId, academicTermId, role) {
  const term = await AcademicTerm.findById(academicTermId).select("year season").lean();
  if (!term) fail(404, "Academic term not found");
  const Model = role === "NormalStudent" ? NormalStudentSchedule : AdvisingStudentSchedule;
  const schedules = await Model.find({ student: studentId, academicTerm: academicTermId })
    .populate({ path: "courses.course", model: Course, select: "courseCode courseName creditHours" })
    .populate({ path: "courses.offering", model: CourseOffering, select: "course academicTerm slots instructors" }).limit(2).lean();
  if (schedules.length > 1) fail(409, "Multiple schedules exist for this student and term; selection requires resolution");
  return { term, schedule: schedules[0] ?? null };
}

// `action` only words the refusal below ("downloaded" for the PDF, req 49; "synced to your calendar", req 116).
function exportData(student, term, schedule, action = "downloaded") {
  if (!schedule) fail(404, "No schedule exists for the requested term");
  // TODO: awaiting tasks 30/81 — assignment/processing owners persist the finalized
  // schedules read here. Export must never call these mutation operations.
  const normalStates = ["Schedule Assigned", "Swap Request Open", "Swap Completed", "Swap Withdrawn", "Swap Expired"];
  const processed = student.role === "NormalStudent" ? normalStates.includes(schedule.status) : schedule.status === "Processed";
  if (!processed) fail(409, `Only a processed schedule may be ${action}`);
  const courses = schedule.courses.map((entry) => {
    if (!entry.course || !entry.offering) fail(409, "Schedule references a missing course or offering");
    if (String(entry.offering.course) !== String(entry.course._id) || String(entry.offering.academicTerm) !== String(term._id)) {
      fail(409, "Schedule offering does not match the course and term");
    }
    const slots = entry.slots.map((reference) => {
      const slot = entry.offering.slots.find((s) => String(s._id) === String(reference.slotId));
      if (!slot || slot.type !== reference.type) fail(409, "Schedule references a missing or mismatched slot");
      return { type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room };
    });
    // instructors: plain names from the offering (req 116 puts them in the calendar event; the PDFs ignore them)
    return { course: entry.course, slots, instructors: entry.offering.instructors || [] };
  });
  return { student, term, status: schedule.status, groupNumber: schedule.groupNumber ?? null, courses };
}

module.exports = { readForTerm, exportData };
