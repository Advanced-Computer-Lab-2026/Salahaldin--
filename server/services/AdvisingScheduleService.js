/** Shared draft-schedule operations for requirements 63, 70, 71 and 72. */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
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

async function readSelectedDraft(student, academicTermId) {
  if (academicTermId !== undefined) {
    const term = await readTerm(academicTermId);
    return { term, schedule: await readEditableSchedule(student, term) };
  }

  // Req 70 is scoped to the term selected for the open draft. If there is
  // exactly one editable draft, its stored term is the selected term. Do not
  // silently substitute the system's current term.
  const drafts = await AdvisingStudentSchedule.find({
    student: student._id,
    status: { $in: ["Draft", "Reopened"] },
  }).select("student academicTerm status courses").limit(2);
  if (drafts.length > 1) {
    fail(409, "More than one editable draft exists; provide academicTermId to select the term");
  }
  if (!drafts.length) fail(404, "No draft schedule exists; open one first");

  const term = await AcademicTerm.findById(drafts[0].academicTerm).lean();
  if (!term) fail(409, "The draft references a missing academic term");
  return { term, schedule: drafts[0] };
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

/** List published courses the student can add in the draft's selected term. */
async function listEligibleCourses({ studentId, academicTermId }) {
  const student = await readStudent(studentId);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  const transcript = await AcademicRecordsService.readResults(student._id);
  const { passedCourseIds } = AcademicRecordsService.classifyResults(transcript);
  const mandatory = await mandatoryCandidates(student._id);
  const mandatoryIds = new Set(mandatory.map((candidate) => String(candidate.course._id)));
  const selectedIds = new Set(schedule.courses.map((entry) => String(entry.course)));

  const offerings = await CourseOffering.find({ academicTerm: term._id, publicationStatus: "Published" })
    .select("_id course academicTerm eligibleGroups publicationStatus")
    .populate({
      path: "course",
      model: Course,
      select: "courseCode courseName creditHours courseType facultyMajor recommendedSemester offeringSeason prerequisites",
      populate: { path: "prerequisites", model: Course, select: "courseCode" },
    })
    .lean();

  // Mongoose omits dangling refs from populated arrays. Read the stored IDs as
  // well so broken prerequisite data cannot appear to be an empty list.
  const referencedCourseIds = offerings.map((offering) => offering.course?._id).filter(Boolean);
  const storedCourses = await Course.find({ _id: { $in: referencedCourseIds } })
    .select("_id prerequisites")
    .lean();
  const storedPrerequisiteIds = new Map(storedCourses.map((course) => [
    String(course._id),
    course.prerequisites || [],
  ]));

  const result = [];
  const matchedCourseIds = new Set();
  for (const offering of offerings) {
    const course = offering.course;
    if (!course) fail(409, "A published offering references a missing course");
    const courseId = String(course._id);
    if (matchedCourseIds.has(courseId)) {
      fail(409, "Multiple published offerings exist for the same course and term");
    }
    matchedCourseIds.add(courseId);

    if (!Array.isArray(course.offeringSeason) || !course.offeringSeason.includes(term.season)) continue;
    const hasEligibleGroup = (offering.eligibleGroups || []).some((group) =>
      group.major === student.major && group.semester === student.currentSemester
    );
    const majorEligible = (course.facultyMajor || []).includes(student.major);
    if (!majorEligible || !hasEligibleGroup || selectedIds.has(courseId) || mandatoryIds.has(courseId) || passedCourseIds.has(courseId)) continue;

    const prerequisites = course.prerequisites || [];
    const storedPrerequisites = storedPrerequisiteIds.get(courseId) || [];
    if (prerequisites.filter((prerequisite) => prerequisite?._id).length !== storedPrerequisites.length
      || prerequisites.some((prerequisite) => !prerequisite?._id)) {
      fail(409, `${course.courseCode} references a missing prerequisite course`);
    }
    if (!prerequisites.every((prerequisite) => passedCourseIds.has(String(prerequisite._id)))) continue;

    result.push({
      course: {
        _id: course._id,
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours ?? null,
        courseType: course.courseType ?? null,
        prerequisites: prerequisites.map((prerequisite) => ({ _id: prerequisite._id, courseCode: prerequisite.courseCode })),
      },
      offering: {
        _id: offering._id,
        academicTerm: offering.academicTerm,
        publicationStatus: offering.publicationStatus,
      },
    });
  }

  result.sort((a, b) => a.course.courseCode.localeCompare(b.course.courseCode));
  return {
    student: {
      _id: student._id,
      fullName: student.fullName,
      studentId: student.studentId,
      major: student.major,
      currentSemester: student.currentSemester,
    },
    academicTerm: { _id: term._id, year: term.year, season: term.season },
    courses: result,
  };
}

module.exports = {
  readStudent,
  readTerm,
  readEditableSchedule,
  mandatoryCandidates,
  selectMandatoryCourses,
  listEligibleCourses,
};
