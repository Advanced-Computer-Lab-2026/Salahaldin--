/** Shared draft-schedule operations for requirements 63, 70, 71 and 72. */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const AcademicRecordsService = require("./AcademicRecordsService");
const CapacityService = require("./CapacityService");
const CreditHoursService = require("./CreditHoursService");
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

async function activeExtraHours(studentId) {
  const requests = await ExtraHoursRequest.find({
    student: studentId,
    coordinatorDecision: "Approved",
    settlementStatus: { $in: ["Paid", "Deferred to Next Installment"] },
  }).select("courses").lean();

  let total = 0;
  const byCourse = new Map();
  for (const request of requests) {
    for (const item of request.courses || []) {
      if (!item.course || !Number.isFinite(item.hours) || item.hours < 0) {
        fail(409, "An activated extra-hours request has invalid course-hour data");
      }
      const id = String(item.course);
      total += item.hours;
      byCourse.set(id, (byCourse.get(id) || 0) + item.hours);
    }
  }
  return { total, byCourse };
}

async function creditHoursSummary(student, schedule) {
  const ids = schedule.courses.map((entry) => entry.course).filter(Boolean);
  const courses = await Course.find({ _id: { $in: ids } }).select("creditHours").lean();
  const byId = new Map(courses.map((course) => [String(course._id), course]));
  let selectedCreditHours = 0;
  for (const entry of schedule.courses) {
    const course = byId.get(String(entry.course));
    if (!course || !Number.isFinite(course.creditHours) || course.creditHours < 0) {
      fail(409, "A selected course is missing valid credit-hour data");
    }
    selectedCreditHours += course.creditHours;
  }

  const allowance = CreditHoursService.allowanceFor(student);
  if (!Number.isFinite(allowance.allowedHours) || !Number.isFinite(allowance.maxWithExtraHours)) {
    fail(409, "The student's credit-hour allowance cannot be calculated");
  }
  const extra = await activeExtraHours(student._id);
  return {
    selectedCreditHours,
    allowedCreditHours: allowance.allowedHours,
    extraCreditHours: extra.total,
    remainingCreditHours: allowance.allowedHours + extra.total - selectedCreditHours,
    maximumCreditHours: allowance.maxWithExtraHours,
    allowanceRule: allowance.rule,
    activeExtraByCourse: extra.byCourse,
  };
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

  // Keep the stored prerequisite references alongside the populated course.
  // Mongoose omits dangling refs from populated arrays, which would otherwise
  // make a broken prerequisite list look empty and therefore eligible.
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

/** Add a course returned by req 70 to the editable draft (req 71). */
async function addNonMandatoryCourse({ studentId, academicTermId, courseId }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  const student = await readStudent(studentId);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  const requiredMandatory = await mandatoryCandidates(student._id);
  const selectedMandatory = new Set(
    schedule.courses.filter((entry) => entry.isMandatory).map((entry) => String(entry.course))
  );
  if (requiredMandatory.some((item) => !selectedMandatory.has(String(item.course._id)))) {
    fail(409, "Select all current mandatory courses before adding a non-mandatory course");
  }

  const eligible = await listEligibleCourses({ studentId, academicTermId: String(term._id) });
  const candidate = eligible.courses.find((item) => String(item.course._id) === courseId.toLowerCase());
  if (!candidate) fail(400, "The course is not eligible for this student in the selected term");

  const courseHours = candidate.course.creditHours;
  if (!Number.isFinite(courseHours) || courseHours < 0) fail(409, "The eligible course has invalid credit-hour data");
  const summary = await creditHoursSummary(student, schedule);
  const nextTotal = summary.selectedCreditHours + courseHours;
  if (nextTotal > summary.maximumCreditHours) {
    fail(409, "Adding this course would exceed the maximum credit-hour limit");
  }
  if (nextTotal > summary.allowedCreditHours
    && (summary.activeExtraByCourse.get(courseId.toLowerCase()) || 0) < courseHours) {
    fail(409, "This course needs activated extra hours covering the course before it can be added");
  }

  schedule.courses.push({
    course: candidate.course._id,
    offering: candidate.offering._id,
    slots: [],
    isMandatory: false,
  });
  await schedule.save();
  return schedule;
}

/** Remove a non-mandatory course and release its reserved seats (req 72). */
async function removeNonMandatoryCourse({ studentId, academicTermId, courseId }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  const student = await readStudent(studentId);
  const { schedule } = await readSelectedDraft(student, academicTermId);
  const index = schedule.courses.findIndex((entry) => String(entry.course) === courseId.toLowerCase());
  if (index < 0) fail(404, "The course is not in this draft schedule");

  const entry = schedule.courses[index];
  if (entry.isMandatory !== false) {
    fail(409, "Only a course explicitly marked non-mandatory can be removed with this action");
  }

  const slotRefs = entry.slots || [];
  const changes = [];
  if (slotRefs.length) {
    if (!entry.offering) fail(409, "The scheduled course has assigned slots but no offering reference");
    const offering = await CourseOffering.findById(entry.offering).select("slots").lean();
    if (!offering) fail(409, "The scheduled course references a missing offering");
    const seen = new Set();
    for (const assigned of slotRefs) {
      const slotId = String(assigned.slotId || "");
      if (!mongoose.isObjectIdOrHexString(slotId) || seen.has(slotId)) {
        fail(409, "The scheduled course has invalid or duplicate slot references");
      }
      seen.add(slotId);
      if (!(offering.slots || []).some((slot) => String(slot._id) === slotId)) {
        fail(409, "The scheduled course references a missing offering slot");
      }
      changes.push({ offeringId: offering._id, slotId, delta: -1 });
    }
  }

  const capacity = await CapacityService.applySeatChanges(changes);
  if (!capacity.ok) fail(409, "A slot's capacity changed; reload the draft and try again");

  schedule.courses.splice(index, 1);
  try {
    await schedule.save();
  } catch (error) {
    await CapacityService.applySeatChanges(changes.map((change) => ({ ...change, delta: -change.delta })));
    throw error;
  }
  return schedule;
}

/** Return the credit-hour totals for the currently selected draft term (req 73). */
async function getCreditHoursSummary({ studentId, academicTermId }) {
  const student = await readStudent(studentId);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  const summary = await creditHoursSummary(student, schedule);
  return {
    student: {
      _id: student._id,
      fullName: student.fullName,
      studentId: student.studentId,
    },
    academicTerm: { _id: term._id, year: term.year, season: term.season },
    selectedCreditHours: summary.selectedCreditHours,
    allowedCreditHours: summary.allowedCreditHours,
    extraCreditHours: summary.extraCreditHours,
    remainingCreditHours: summary.remainingCreditHours,
    maximumCreditHours: summary.maximumCreditHours,
    allowanceRule: summary.allowanceRule,
  };
}

/** Persist an incomplete editable schedule without running validation (req 74). */
async function saveDraft({ studentId, academicTermId }) {
  const student = await readStudent(studentId);
  const { schedule } = await readSelectedDraft(student, academicTermId);
  schedule.status = "Draft";
  await schedule.save();
  return schedule;
}

module.exports = {
  readStudent,
  readTerm,
  readEditableSchedule,
  readSelectedDraft,
  mandatoryCandidates,
  selectMandatoryCourses,
  listEligibleCourses,
  activeExtraHours,
  creditHoursSummary,
  addNonMandatoryCourse,
  removeNonMandatoryCourse,
  getCreditHoursSummary,
  saveDraft,
};
