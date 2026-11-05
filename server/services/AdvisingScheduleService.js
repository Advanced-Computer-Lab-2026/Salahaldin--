/** Shared draft-schedule operations for requirements 63, 70, 71 and 72. */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const CourseOffering = require("../models/CourseOffering");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const AcademicRecordsService = require("./AcademicRecordsService");
const WorkflowStatusService = require("./WorkflowStatusService");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

async function readStudent(studentId) {
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)) {
    fail(400, "Invalid studentId");
  }
  const student = await User.findById(studentId)
    .select("_id fullName studentId role major currentSemester academicStanding gpa")
    .lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  return student;
}

async function readTerm(academicTermId) {
  if (academicTermId !== undefined) {
    if (typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId)) {
      fail(400, "Invalid academicTermId");
    }
    const term = await AcademicTerm.findById(academicTermId).lean();
    if (!term) fail(404, "Academic term not found");
    return term;
  }
  const term = await WorkflowStatusService.getCurrentTerm();
  if (!term) fail(404, "No academic term is available");
  return term;
}

async function readEditableSchedule(student, term) {
  const schedules = await AdvisingStudentSchedule.find({ student: student._id, academicTerm: term._id })
    .limit(2);
  if (schedules.length > 1) {
    fail(409, "Multiple schedules exist for this student and term; resolve them before editing");
  }
  const schedule = schedules[0];
  if (!schedule) fail(404, "No draft schedule exists; open one first");
  if (!["Draft", "Reopened"].includes(schedule.status)) {
    fail(409, `The schedule cannot be edited while its status is ${schedule.status}`);
  }
  return schedule;
}

async function mandatoryCandidates(studentId) {
  const results = await AcademicRecordsService.readResults(studentId);
  const { failedCourses } = AcademicRecordsService.classifyResults(results);
  const approved = await MandatoryCourseRemovalRequest.find({ student: studentId, status: "Approved" })
    .select("course")
    .lean();
  const removedIds = new Set(approved.map((request) => String(request.course)));
  return failedCourses.filter((candidate) => !removedIds.has(String(candidate.course._id)));
}

/** Replace the draft's selected mandatory-course set using the Req. 61 candidates. */
async function selectMandatoryCourses({ studentId, academicTermId, courseIds }) {
  const student = await readStudent(studentId);
  const term = await readTerm(academicTermId);
  const schedule = await readEditableSchedule(student, term);

  if (!Array.isArray(courseIds)) fail(400, "courseIds must be an array");
  const requestedIds = courseIds.map((id) => {
    if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) {
      fail(400, "Every courseIds entry must be a valid course id");
    }
    return id.toLowerCase();
  });
  if (new Set(requestedIds).size !== requestedIds.length) fail(400, "courseIds cannot contain duplicates");

  const candidates = await mandatoryCandidates(student._id);
  const candidateById = new Map(candidates.map((candidate) => [String(candidate.course._id), candidate.course]));
  const invalid = requestedIds.filter((id) => !candidateById.has(id));
  if (invalid.length) {
    fail(400, "Every selected course must be a currently failed or unattended mandatory-course candidate");
  }

  const selectedOffers = await CourseOffering.find({
    course: { $in: requestedIds },
    academicTerm: term._id,
    publicationStatus: "Published",
  }).select("_id course academicTerm publicationStatus slots").lean();
  const offersByCourse = new Map();
  for (const offer of selectedOffers) {
    const key = String(offer.course);
    if (offersByCourse.has(key)) fail(409, "Multiple published offerings exist for a selected course and term");
    offersByCourse.set(key, offer);
  }

  const existingByCourse = new Map(schedule.courses.map((entry) => [String(entry.course), entry]));
  const selectedIdSet = new Set(requestedIds);
  const nonMandatory = schedule.courses.filter((entry) => !entry.isMandatory && !selectedIdSet.has(String(entry.course)));
  const selected = requestedIds.map((courseId) => {
    const previous = existingByCourse.get(courseId);
    const offering = offersByCourse.get(courseId) || null;
    const sameOffering = previous && offering && String(previous.offering) === String(offering._id);
    return {
      course: candidateById.get(courseId)._id,
      offering: offering?._id || null,
      slots: sameOffering ? previous.slots : [],
      isMandatory: true,
    };
  });

  // Req 63 says mandatory courses come before the other selected courses.
  schedule.courses = [...selected, ...nonMandatory];
  await schedule.save();
  return schedule;
}

module.exports = { readStudent, readTerm, readEditableSchedule, mandatoryCandidates, selectMandatoryCourses };
