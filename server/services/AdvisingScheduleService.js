/** Shared draft-schedule operations for requirements 63, 70, 71, 72 and 78. */

const mongoose = require("mongoose");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const SlotChangeRequest = require("../models/SlotChangeRequest");
const AcademicRecordsService = require("./AcademicRecordsService");
const CapacityService = require("./CapacityService");
const CreditHoursService = require("./CreditHoursService");
const WorkflowStatusService = require("./WorkflowStatusService");
const FinancialReversalAlertService = require("./FinancialReversalAlertService");
const { DAYS } = require("./OfferingSlotsService");

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

async function readStudent(studentId) {
  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)) {
    fail(400, "Invalid studentId");
  }
  const student = await User.findById(studentId)
    .select("_id fullName studentId role major currentSemester academicStanding gpa assignedAdvisor")
    .lean();
  if (!student || student.role !== "AdvisingStudent") fail(404, "Advising student not found");
  return student;
}

// Team decision: an Advisor may open or edit only the drafts of their own assigned students; a Coordinator may
// open or edit any student's draft. Reading (eligible courses, credit hours, validation) stays open to both (req 53).
function assertCanEdit(user, student) {
  if (user?.role === "Advisor" && String(student.assignedAdvisor || "") !== String(user._id)) {
    fail(403, "Only this student's assigned advisor can open or edit their draft schedule");
  }
}

// Whether an offering's (or a lecture slot's) eligible groups let this student in: a group of the student's major
// in their current semester or an earlier one. An earlier semester covers a retake of a failed course and a course
// the student could not take before because a prerequisite was missing: once the prerequisite is passed, the
// course is taken in its own season (req 70, "the student's semester progression"). Later semesters stay closed.
function openToStudent(groups, student) {
  if (!Number.isInteger(student.currentSemester)) return false;
  return (groups || []).some((group) =>
    group.major === student.major && Number.isInteger(group.semester) && group.semester <= student.currentSemester
  );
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
  // The whole document, like readEditableSchedule: req 80 compares updatedAt to detect a concurrent edit, and a
  // projection without it made every "mark ready" without academicTermId fail as "the draft changed".
  const drafts = await AdvisingStudentSchedule.find({
    student: student._id,
    status: { $in: ["Draft", "Reopened"] },
  }).limit(2);
  if (drafts.length > 1) {
    fail(409, "More than one editable draft exists; provide academicTermId to select the term");
  }
  if (!drafts.length) fail(404, "No draft schedule exists; open one first");

  const term = await AcademicTerm.findById(drafts[0].academicTerm).lean();
  if (!term) fail(409, "The draft references a missing academic term");
  return { term, schedule: drafts[0] };
}

/**
 * For reads that change nothing (req 79 validation): the student's schedule in any status, so it can be checked
 * after it left Draft too (e.g. the Process page, req 81). With academicTermId, that term's schedule. Without it, the
 * same term an edit would pick (the one editable draft), or, when there is none, the current term's schedule.
 * Editing keeps using readSelectedDraft, which refuses a schedule that is not Draft or Reopened.
 */
async function readScheduleToView(student, academicTermId) {
  let term;
  if (academicTermId !== undefined) {
    term = await readTerm(academicTermId);
  } else {
    const drafts = await AdvisingStudentSchedule.find({ student: student._id, status: { $in: ["Draft", "Reopened"] } })
      .select("academicTerm").limit(2).lean();
    if (drafts.length > 1) fail(409, "More than one editable draft exists; provide academicTermId to select the term");
    term = drafts.length ? await AcademicTerm.findById(drafts[0].academicTerm).lean() : await readTerm(undefined);
    if (!term) fail(409, "The draft references a missing academic term");
  }
  const schedules = await AdvisingStudentSchedule.find({ student: student._id, academicTerm: term._id }).limit(2);
  if (schedules.length > 1) fail(409, "Multiple schedules exist for this student and term; resolve them first");
  if (!schedules.length) fail(404, `No advising schedule exists for this student in ${term.season} ${term.year}`);
  return { term, schedule: schedules[0] };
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

// The mandatory candidates split by whether the term has a published offering for them. A failed course that is not
// offered in this term (e.g. a Spring-only course in a Winter term) cannot be taken now, so this term's draft is not
// required to hold it; it stays mandatory and is due in a term that offers it.
async function mandatoryForTerm(studentId, termId) {
  const candidates = await mandatoryCandidates(studentId);
  const offerings = await CourseOffering.find({
    academicTerm: termId,
    publicationStatus: "Published",
    course: { $in: candidates.map((candidate) => candidate.course._id) },
  })
    .select("course")
    .lean();
  const offered = new Set(offerings.map((offering) => String(offering.course)));
  return {
    offered: candidates.filter((candidate) => offered.has(String(candidate.course._id))),
    notOffered: candidates.filter((candidate) => !offered.has(String(candidate.course._id))),
  };
}

// Seat changes that give back every seat held by the given schedule entries' slots (req 72, 78: seats are never leaked).
function releaseChangesFor(entries) {
  const changes = [];
  for (const entry of entries) {
    for (const assigned of entry.slots || []) {
      if (!entry.offering || !assigned.slotId) fail(409, "A scheduled course has a slot without an offering; reload the draft and try again");
      changes.push({ offeringId: entry.offering, slotId: assigned.slotId, delta: -1 });
    }
  }
  return changes;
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
async function selectMandatoryCourses({ user, studentId, academicTermId, courseIds }) {
  const student = await readStudent(studentId);
  assertCanEdit(user, student);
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
  // A failed course with no published offering this term can't be taken now (see mandatoryForTerm).
  const notOffered = requestedIds.filter((id) => !offersByCourse.has(id)).map((id) => candidateById.get(id).courseCode);
  if (notOffered.length) {
    fail(400, `${notOffered.join(", ")} ${notOffered.length === 1 ? "has" : "have"} no published offering in ${term.season} ${term.year}, so ${notOffered.length === 1 ? "it" : "they"} cannot be taken this term`);
  }

  const existingByCourse = new Map(schedule.courses.map((entry) => [String(entry.course), entry]));
  const selectedIdSet = new Set(requestedIds);
  const nonMandatory = schedule.courses.filter((entry) => !entry.isMandatory && !selectedIdSet.has(String(entry.course)));
  // Seats to give back: mandatory courses left out of the new selection, and kept courses whose offering changed
  // (their old slots are dropped).
  const dropped = [];
  for (const entry of schedule.courses) {
    const id = String(entry.course);
    if (entry.isMandatory && !selectedIdSet.has(id)) dropped.push(entry);
    else if (selectedIdSet.has(id) && entry.slots?.length && String(entry.offering) !== String(offersByCourse.get(id)._id)) dropped.push(entry);
  }
  const selected = requestedIds.map((courseId) => {
    const previous = existingByCourse.get(courseId);
    const offering = offersByCourse.get(courseId);
    const sameOffering = previous && String(previous.offering) === String(offering._id);
    return {
      course: candidateById.get(courseId)._id,
      offering: offering._id,
      slots: sameOffering ? previous.slots : [],
      isMandatory: true,
    };
  });

  // Req 60: course edits must not bypass the bachelor-project limits.
  await require("./BachelorProjectScheduleService").assertCourseLimits(schedule, term, [...selected, ...nonMandatory]);
  const changes = releaseChangesFor(dropped);
  const capacity = await CapacityService.applySeatChanges(changes);
  if (!capacity.ok) fail(409, "A slot's capacity changed; reload the draft and try again");

  // Req 63 says mandatory courses come before the other selected courses.
  const before = schedule.courses.map((entry) => String(entry.course));
  schedule.courses = [...selected, ...nonMandatory];
  try {
    await schedule.save();
  } catch (error) {
    await CapacityService.applySeatChanges(changes.map((change) => ({ ...change, delta: -change.delta })));
    throw error;
  }
  // req 120: a mandatory course left out of the new selection may be one the student paid extra hours for.
  const kept = new Set(schedule.courses.map((entry) => String(entry.course)));
  await FinancialReversalAlertService.afterCoursesRemoved({ studentId: student._id, scheduleIds: [schedule._id], courseIds: before.filter((id) => !kept.has(id)) });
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
    // The student's current semester or an earlier one (a course skipped for a missing prerequisite), never a later one.
    const hasEligibleGroup = openToStudent(offering.eligibleGroups, student);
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

const SLOT_TYPE_ORDER = ["Lecture", "Tutorial", "Lab"];
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const sessionView = (slot) => ({
  slotId: slot._id,
  day: slot.day,
  startTime: slot.startTime,
  endTime: slot.endTime,
  room: slot.room,
  maxCapacity: slot.maxCapacity,
  assignedCount: slot.assignedCount,
  remainingCapacity: slot.remainingCapacity,
});

/**
 * The lecture, tutorial and lab groups a draft course can be given, with their remaining seats (req 75).
 * Groups are listed the way they are assigned (req 79 expects every session of one group): lecture groups
 * open to the student's major and semester, then the tutorials and labs of those lecture groups. Full groups
 * are listed too (isFull) so the advisor can see why one can't be picked. Each group says whether the student
 * already holds it and which assigned sessions it overlaps: other courses', and this course's sessions of the
 * other types (a warning, not a block).
 */
async function listCourseSlots({ studentId, academicTermId, courseId }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  const student = await readStudent(studentId);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  const entry = schedule.courses.find((item) => String(item.course) === courseId.toLowerCase());
  if (!entry) fail(404, "The course is not in this draft schedule; add it first");
  const { offering, groups, heldIds } = await courseGroups(student, schedule, entry);

  return {
    student: { _id: student._id, fullName: student.fullName, studentId: student.studentId, major: student.major, currentSemester: student.currentSemester },
    academicTerm: { _id: term._id, year: term.year, season: term.season },
    course: offering.course,
    offering: { _id: offering._id, publicationStatus: offering.publicationStatus },
    isMandatory: entry.isMandatory === true,
    assignedSlotIds: [...heldIds],
    groups,
  };
}

/**
 * The groups of one scheduled course (`entry`, one of `schedule.courses`) that are open to the student, with
 * seats, isAssigned and clashes, for any schedule status: req 75 uses it on a draft, req 47 on the schedule a
 * slot-change request is about. Returns { offering (with its course), groups, heldIds (this course's slot ids) }.
 */
async function courseGroups(student, schedule, entry) {
  if (!entry.offering) fail(409, "The scheduled course has no offering reference");

  const offering = await CourseOffering.findById(entry.offering)
    .select("course publicationStatus slots")
    .populate({ path: "course", model: Course, select: "courseCode courseName creditHours" })
    .lean();
  if (!offering || !offering.course) fail(409, "The scheduled course references a missing offering");

  // The sessions the student already holds, for the clash warnings: every other course's, and this course's own
  // sessions of the other types (a new tutorial replaces the held tutorial, but must still fit around the held lab).
  const holding = schedule.courses.filter((item) => item.offering && (item.slots || []).length > 0);
  const heldOfferings = await CourseOffering.find({ _id: { $in: holding.map((item) => item.offering) } })
    .select("course slots")
    .populate({ path: "course", model: Course, select: "courseCode" })
    .lean();
  const offeringById = new Map(heldOfferings.map((item) => [String(item._id), item]));
  const held = [];
  for (const item of holding) {
    const heldOffering = offeringById.get(String(item.offering));
    for (const assigned of item.slots) {
      const slot = (heldOffering?.slots || []).find((s) => String(s._id) === String(assigned.slotId));
      if (slot) held.push({ courseId: item.course, courseCode: heldOffering.course?.courseCode, own: item === entry, slot });
    }
  }

  const slots = offering.slots || [];
  const hasLectures = slots.some((slot) => slot.type === "Lecture");
  const groupsByKey = new Map();
  for (const slot of slots) {
    const key = `${slot.type}-${slot.groupNumber}`;
    if (!groupsByKey.has(key)) groupsByKey.set(key, []);
    groupsByKey.get(key).push(slot);
  }
  // A lecture group's sessions share their eligible groups (req 22), so its first session decides.
  const openLectureGroups = new Set(
    [...groupsByKey.values()]
      .filter((sessions) => sessions[0].type === "Lecture" && openToStudent(sessions[0].eligibleGroups, student))
      .map((sessions) => sessions[0].groupNumber)
  );

  const heldIds = new Set((entry.slots || []).map((assigned) => String(assigned.slotId)));
  const groups = [];
  for (const sessions of groupsByKey.values()) {
    const [first] = sessions;
    const open = first.type === "Lecture"
      ? openLectureGroups.has(first.groupNumber)
      : !hasLectures || openLectureGroups.has(first.lectureGroup);
    if (!open) continue;

    const clashes = [];
    for (const other of held) {
      if (other.own && other.slot.type === first.type) continue;
      if (!sessions.some((slot) => overlaps(slot, other.slot))) continue;
      clashes.push({
        courseId: other.courseId,
        courseCode: other.courseCode,
        type: other.slot.type,
        groupNumber: other.slot.groupNumber,
        day: other.slot.day,
        startTime: other.slot.startTime,
        endTime: other.slot.endTime,
      });
    }

    const remainingCapacity = Math.min(...sessions.map((slot) => slot.remainingCapacity));
    groups.push({
      type: first.type,
      groupNumber: first.groupNumber,
      lectureGroup: first.type === "Lecture" ? undefined : first.lectureGroup,
      sessions: sessions
        .slice()
        .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || String(a.startTime).localeCompare(String(b.startTime)))
        .map(sessionView),
      remainingCapacity, // the seats left for the whole group: the fullest of its sessions
      isFull: !(remainingCapacity > 0),
      isAssigned: sessions.some((slot) => heldIds.has(String(slot._id))),
      clashes,
    });
  }
  groups.sort((a, b) => SLOT_TYPE_ORDER.indexOf(a.type) - SLOT_TYPE_ORDER.indexOf(b.type) || a.groupNumber - b.groupNumber);
  return { offering, groups, heldIds };
}

/** Add a course returned by req 70 to the editable draft (req 71). */
async function addNonMandatoryCourse({ user, studentId, academicTermId, courseId }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  const student = await readStudent(studentId);
  assertCanEdit(user, student);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  // Only the mandatory courses this term offers have to be selected first (req 63).
  const { offered: requiredMandatory } = await mandatoryForTerm(student._id, term._id);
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

  await require("./BachelorProjectScheduleService").assertCourseLimits(schedule, term, [...schedule.courses, { course: candidate.course._id }]);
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
async function removeNonMandatoryCourse({ user, studentId, academicTermId, courseId }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  const student = await readStudent(studentId);
  assertCanEdit(user, student);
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
  // req 120: a course the student paid extra hours for left the draft, so a Coordinator must reverse the charge.
  await FinancialReversalAlertService.afterCoursesRemoved({ studentId: student._id, scheduleIds: [schedule._id], courseIds: [entry.course] });
  return schedule;
}

// A group number as sent: a number, or digits as text ("2"). Anything else (true, "", [2], "2abc") is not a number, so
// it fails the whole-number check below instead of quietly meaning group 1 or 2.
function readGroupNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) return Number(value);
  return NaN;
}

/**
 * Assign one lecture, tutorial or lab group (every session of it) to a draft course (req 76).
 * Only a group req 75 lists can be assigned: open to the student's major and semester, not full, and not
 * overlapping a session the student already holds. A tutorial or lab must belong to the course's assigned
 * lecture group. The seats are taken first in one guarded batch (CapacityService), so two users can never take
 * the same last seat; the draft is then updated only if the course still has no group of that type, and the
 * seats are given back if it doesn't.
 */
async function assignSlot({ user, studentId, academicTermId, courseId, type, groupNumber }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  if (!SLOT_TYPE_ORDER.includes(type)) fail(400, "type must be Lecture, Tutorial or Lab");
  const number = readGroupNumber(groupNumber);
  if (!Number.isInteger(number) || number < 1) fail(400, "groupNumber must be a whole number from 1");
  const name = type === "Lecture" ? `lecture group ${number}` : `${type.toLowerCase()} ${number}`;

  const student = await readStudent(studentId);
  assertCanEdit(user, student);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  const entry = schedule.courses.find((item) => String(item.course) === courseId.toLowerCase());
  if (!entry) fail(404, "The course is not in this draft schedule; add it first");
  if ((entry.slots || []).some((assigned) => assigned.type === type)) {
    fail(409, `The course already has a ${type.toLowerCase()} assigned; change it instead (req 77)`);
  }

  // The same groups, seats and clashes the advisor sees in req 75.
  const view = await listCourseSlots({ studentId, academicTermId: String(term._id), courseId });
  const code = view.course.courseCode;
  const group = view.groups.find((item) => item.type === type && item.groupNumber === number);
  if (!group) {
    const exists = await CourseOffering.exists({ _id: entry.offering, slots: { $elemMatch: { type, groupNumber: number } } });
    if (!exists) fail(404, `${code} has no ${name} in this term`);
    fail(400, `${code} ${name} is not open to this student's major and semester`);
  }

  if (group.lectureGroup !== undefined && group.lectureGroup !== null) {
    const lecture = view.groups.find((item) => item.type === "Lecture" && item.isAssigned);
    if (!lecture) fail(409, `Assign ${code}'s lecture group first; ${name} belongs to lecture group ${group.lectureGroup}`);
    if (lecture.groupNumber !== group.lectureGroup) {
      fail(409, `${code} ${name} belongs to lecture group ${group.lectureGroup}, but the student has lecture group ${lecture.groupNumber}`);
    }
  }
  if (group.clashes.length > 0) {
    const clash = group.clashes.map((c) => `${c.courseCode} ${c.type.toLowerCase()} ${c.groupNumber} (${c.day} ${c.startTime}–${c.endTime})`);
    fail(409, `${code} ${name} overlaps the student's ${clash.join(", ")}`);
  }
  if (group.isFull) fail(409, `${code} ${name} is full`);

  const changes = group.sessions.map((session) => ({ offeringId: entry.offering, slotId: session.slotId, delta: 1 }));
  const capacity = await CapacityService.applySeatChanges(changes);
  if (!capacity.ok) fail(409, `${code} ${name} has just been filled by someone else; reload the slots and pick another group`);

  const added = await AdvisingStudentSchedule.updateOne(
    {
      _id: schedule._id,
      status: { $in: ["Draft", "Reopened"] },
      courses: { $elemMatch: { _id: entry._id, "slots.type": { $ne: type } } },
    },
    { $push: { "courses.$.slots": { $each: group.sessions.map((session) => ({ slotId: session.slotId, type })) } } }
  );
  if (added.modifiedCount !== 1) {
    await CapacityService.applySeatChanges(changes.map((change) => ({ ...change, delta: -change.delta })));
    fail(409, "The draft changed while the slot was being assigned; reload it and try again");
  }
  return AdvisingStudentSchedule.findById(schedule._id);
}

/**
 * Change a draft course's lecture, tutorial or lab group to another one (req 77). The new group follows the
 * assign rules (req 76): listed by req 75, not full, no overlap with the student's other sessions (the group being
 * replaced is left out). A lecture group can't change while a tutorial or lab of the old one is assigned.
 * The old group's seats are given back and the new group's taken in one guarded batch, so the student keeps the
 * old group if someone takes the last new seat first; the draft is then updated only if the course's slots are
 * still exactly what was read, and the seats are swapped back if they aren't.
 */
async function changeSlot({ user, studentId, academicTermId, courseId, type, groupNumber }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  if (!SLOT_TYPE_ORDER.includes(type)) fail(400, "type must be Lecture, Tutorial or Lab");
  const number = readGroupNumber(groupNumber);
  if (!Number.isInteger(number) || number < 1) fail(400, "groupNumber must be a whole number from 1");
  const name = type === "Lecture" ? `lecture group ${number}` : `${type.toLowerCase()} ${number}`;

  const student = await readStudent(studentId);
  assertCanEdit(user, student);
  const { term, schedule } = await readSelectedDraft(student, academicTermId);
  const entry = schedule.courses.find((item) => String(item.course) === courseId.toLowerCase());
  if (!entry) fail(404, "The course is not in this draft schedule; add it first");
  const oldRefs = (entry.slots || []).filter((assigned) => assigned.type === type);
  if (oldRefs.length === 0) fail(409, `The course has no ${type.toLowerCase()} assigned yet; assign one instead (req 76)`);

  const view = await listCourseSlots({ studentId, academicTermId: String(term._id), courseId });
  const code = view.course.courseCode;
  const current = view.groups.find((item) => item.type === type && item.isAssigned);
  if (current && current.groupNumber === number) fail(409, `${code} already has ${name}; nothing to change`);
  const group = view.groups.find((item) => item.type === type && item.groupNumber === number);
  if (!group) {
    const exists = await CourseOffering.exists({ _id: entry.offering, slots: { $elemMatch: { type, groupNumber: number } } });
    if (!exists) fail(404, `${code} has no ${name} in this term`);
    fail(400, `${code} ${name} is not open to this student's major and semester`);
  }

  // A pending slot-change request (req 40) is about the slot being replaced; it must be answered or withdrawn first.
  const pending = await SlotChangeRequest.exists({
    schedule: schedule._id,
    status: "Pending",
    "currentSlot.slotId": { $in: oldRefs.map((assigned) => assigned.slotId) },
  });
  if (pending) fail(409, `A pending slot-change request is about ${code}'s ${type.toLowerCase()}; answer or withdraw it before changing it`);

  if (type === "Lecture") {
    const attached = view.groups.filter((item) => item.type !== "Lecture" && item.isAssigned && item.lectureGroup !== number);
    if (attached.length > 0) {
      const names = attached.map((item) => `${item.type.toLowerCase()} ${item.groupNumber}`).join(" and ");
      fail(409, `${code} ${names} belong${attached.length === 1 ? "s" : ""} to the current lecture group; remove or change ${attached.length === 1 ? "it" : "them"} before changing the lecture group`);
    }
  } else if (group.lectureGroup !== undefined && group.lectureGroup !== null) {
    const lecture = view.groups.find((item) => item.type === "Lecture" && item.isAssigned);
    if (!lecture || lecture.groupNumber !== group.lectureGroup) {
      fail(409, `${code} ${name} belongs to lecture group ${group.lectureGroup}, but the student has ${lecture ? `lecture group ${lecture.groupNumber}` : "no lecture group"}`);
    }
  }
  if (group.clashes.length > 0) {
    const clash = group.clashes.map((c) => `${c.courseCode} ${c.type.toLowerCase()} ${c.groupNumber} (${c.day} ${c.startTime}–${c.endTime})`);
    fail(409, `${code} ${name} overlaps the student's ${clash.join(", ")}`);
  }
  if (group.isFull) fail(409, `${code} ${name} is full`);

  await swapGroup({ schedule, entry, type, group, statuses: ["Draft", "Reopened"], label: `${code} ${name}`, what: "draft" });
  return AdvisingStudentSchedule.findById(schedule._id);
}

/**
 * Swaps a scheduled course's assigned group of `type` for `group` (one of courseGroups' groups), atomically:
 * req 77 (change a draft's group) and req 48 (approve a slot-change request on a schedule under review).
 * The old group's seats are given back and the new group's taken in one guarded batch (CapacityService), so if
 * someone takes the last new seat first nothing changes; the schedule is then updated only if its status is one of
 * `statuses` and the course's slots are still exactly what was read, and the seats are swapped back if not.
 * Fails with 409 naming `label` (e.g. "CSEN 301 tutorial 2") and `what` ("draft" or "schedule").
 */
async function swapGroup({ schedule, entry, type, group, statuses, label, what }) {
  const oldRefs = (entry.slots || []).filter((assigned) => assigned.type === type);
  const changes = [
    ...oldRefs.map((assigned) => ({ offeringId: entry.offering, slotId: assigned.slotId, delta: -1 })),
    ...group.sessions.map((session) => ({ offeringId: entry.offering, slotId: session.slotId, delta: 1 })),
  ];
  const capacity = await CapacityService.applySeatChanges(changes);
  if (!capacity.ok) {
    const lost = capacity.failed.delta > 0;
    fail(409, lost
      ? `${label} has just been filled by someone else; the student keeps the current ${type.toLowerCase()}`
      : `The current slot's seat count changed; reload the ${what} and try again`);
  }

  // Swap only if the course's slots are still exactly the ones read above (same ids, same count).
  const heldIds = entry.slots.map((assigned) => assigned.slotId);
  const nextSlots = [
    ...entry.slots.filter((assigned) => assigned.type !== type).map((assigned) => ({ slotId: assigned.slotId, type: assigned.type })),
    ...group.sessions.map((session) => ({ slotId: session.slotId, type })),
  ];
  const swapped = await AdvisingStudentSchedule.updateOne(
    {
      _id: schedule._id,
      status: { $in: statuses },
      courses: { $elemMatch: { _id: entry._id, slots: { $size: heldIds.length }, "slots.slotId": { $all: heldIds } } },
    },
    { $set: { "courses.$.slots": nextSlots } }
  );
  if (swapped.modifiedCount !== 1) {
    await CapacityService.applySeatChanges(changes.map((change) => ({ ...change, delta: -change.delta })));
    fail(409, `The ${what} changed while the slot was being changed; reload it and try again`);
  }
}

/**
 * Remove one assigned lecture, tutorial or lab slot from a draft course and give its seat back (req 78).
 * The course stays in the draft; req 79 then reports the missing slot until another one is assigned.
 * The slot reference is pulled in one conditional write first, so two removals of the same slot can't both
 * release a seat; if the seat can't be released afterwards, the reference is put back.
 */
async function removeSlot({ user, studentId, academicTermId, courseId, slotId }) {
  if (typeof courseId !== "string" || !mongoose.isObjectIdOrHexString(courseId)) {
    fail(400, "A valid courseId is required");
  }
  if (typeof slotId !== "string" || !mongoose.isObjectIdOrHexString(slotId)) {
    fail(400, "A valid slotId is required");
  }
  const student = await readStudent(studentId);
  assertCanEdit(user, student);
  const { schedule } = await readSelectedDraft(student, academicTermId);

  const entry = schedule.courses.find((item) => String(item.course) === courseId.toLowerCase());
  if (!entry) fail(404, "The course is not in this draft schedule");
  const assigned = (entry.slots || []).find((item) => String(item.slotId) === slotId.toLowerCase());
  if (!assigned) fail(404, "The slot is not assigned to this course in the draft");
  if (!entry.offering) fail(409, "The scheduled course has assigned slots but no offering reference");

  // A pending slot-change request (req 40) is about this exact slot; it must be answered or withdrawn first.
  const pending = await SlotChangeRequest.exists({ schedule: schedule._id, status: "Pending", "currentSlot.slotId": assigned.slotId });
  if (pending) fail(409, "A pending slot-change request is about this slot; answer or withdraw it before removing the slot");

  const removed = await AdvisingStudentSchedule.updateOne(
    {
      _id: schedule._id,
      status: { $in: ["Draft", "Reopened"] },
      courses: { $elemMatch: { _id: entry._id, "slots.slotId": assigned.slotId } },
    },
    { $pull: { "courses.$.slots": { slotId: assigned.slotId } } }
  );
  if (removed.modifiedCount !== 1) fail(409, "The draft changed while the slot was being removed; reload it and try again");

  try {
    // false only when the slot shows no taken seat, so there is nothing left to give back.
    await CapacityService.releaseSeats(entry.offering, assigned.slotId);
  } catch (error) {
    await AdvisingStudentSchedule.updateOne(
      { _id: schedule._id, "courses._id": entry._id },
      { $push: { "courses.$.slots": { slotId: assigned.slotId, type: assigned.type } } }
    );
    throw error;
  }
  return AdvisingStudentSchedule.findById(schedule._id);
}

/** Return the credit-hour totals for the currently selected draft term (req 73). */
async function getCreditHoursSummary({ studentId, academicTermId }) {
  const student = await readStudent(studentId);
  // A read (req 73): the hours are shown for a schedule in any status, not only an editable draft, so a schedule
  // that is Ready for Student Review, Awaiting Payment Choice or Processed still shows its hours bar.
  const { term, schedule } = await readScheduleToView(student, academicTermId);
  const summary = await creditHoursSummary(student, schedule);
  // Which courses the active (paid or deferred) extra hours cover, and how many hours each: adding a course past the
  // allowance needs coverage for that very course (addNonMandatoryCourse), so the builder can tell before it asks.
  const coveredIds = [...summary.activeExtraByCourse.keys()];
  const coveredCourses = await Course.find({ _id: { $in: coveredIds } }).select("courseCode").lean();
  const codeOf = new Map(coveredCourses.map((course) => [String(course._id), course.courseCode]));
  const activeExtraHours = coveredIds
    .map((id) => ({ course: { _id: id, courseCode: codeOf.get(id) ?? null }, hours: summary.activeExtraByCourse.get(id) }))
    .sort((a, b) => String(a.course.courseCode).localeCompare(String(b.course.courseCode)));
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
    activeExtraHours, // [{ course: { _id, courseCode }, hours }], [] when there are none
  };
}

/** Persist an incomplete editable schedule without running validation (req 74). */
async function saveDraft({ user, studentId, academicTermId }) {
  const student = await readStudent(studentId);
  assertCanEdit(user, student);
  const { schedule } = await readSelectedDraft(student, academicTermId);
  schedule.status = "Draft";
  await schedule.save();
  return schedule;
}

module.exports = {
  readStudent,
  assertCanEdit,
  openToStudent,
  mandatoryForTerm,
  readTerm,
  readEditableSchedule,
  readSelectedDraft,
  readScheduleToView,
  mandatoryCandidates,
  selectMandatoryCourses,
  listEligibleCourses,
  listCourseSlots,
  courseGroups,
  activeExtraHours,
  creditHoursSummary,
  addNonMandatoryCourse,
  removeNonMandatoryCourse,
  assignSlot,
  changeSlot,
  swapGroup,
  removeSlot,
  getCreditHoursSummary,
  saveDraft,
};
