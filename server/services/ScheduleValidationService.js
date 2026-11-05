/**
 * Computes advising-draft validation findings on read (req 79). The same
 * result gates the Ready for Student Review transition (req 80): isValid is
 * true when no issue is blocking. Each issue has blocking: true, except notes
 * (blocking: false) such as a mandatory course this term does not offer.
 */

const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const Course = require("../models/Course");
const AcademicRecordsService = require("./AcademicRecordsService");
const AdvisingScheduleService = require("./AdvisingScheduleService");
const BachelorProjectService = require("./BachelorProjectService");

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function idOf(value) {
  return String(value?._id || value || "");
}

function isValidTimeRange(slot) {
  return TIME.test(slot.startTime || "")
    && TIME.test(slot.endTime || "")
    && slot.startTime < slot.endTime;
}

function addIssue(issues, code, message, details = {}) {
  issues.push({ code, message, blocking: true, ...details });
}

// Something the Advisor should know that does not stop the schedule from being valid (blocking: false).
function addNote(issues, code, message, details = {}) {
  issues.push({ code, message, blocking: false, ...details });
}

async function validate({ student, term, schedule }) {
  const issues = [];
  const populated = await AdvisingStudentSchedule.findById(schedule._id)
    .populate({
      path: "courses.course",
      model: Course,
      select: "courseCode courseName creditHours courseType facultyMajor offeringSeason prerequisites",
      populate: { path: "prerequisites", model: Course, select: "courseCode" },
    })
    .populate({
      path: "courses.offering",
      select: "course academicTerm publicationStatus eligibleGroups slots",
    })
    .lean();

  if (!populated) {
    addIssue(issues, "SCHEDULE_MISSING", "The draft schedule no longer exists.");
    return { isValid: false, issues, creditHours: null };
  }
  // A schedule with no course is not complete, so it can't be marked Ready for Student Review (req 80).
  if (!(populated.courses || []).length) {
    addIssue(issues, "SCHEDULE_EMPTY", "The draft has no courses yet.");
  }

  // Compare populated prerequisite refs with the stored IDs. Mongoose removes
  // unresolved array refs during populate, so inspect raw refs to report them.
  const selectedCourseIds = (populated.courses || [])
    .map((entry) => idOf(entry.course))
    .filter(Boolean);
  const storedCourses = await Course.find({ _id: { $in: selectedCourseIds } })
    .select("_id prerequisites")
    .lean();
  const storedPrerequisiteIds = new Map(storedCourses.map((course) => [
    String(course._id),
    course.prerequisites || [],
  ]));

  let passedCourseIds = new Set();
  let recordsValid = true;
  try {
    const results = await AcademicRecordsService.readResults(student._id);
    ({ passedCourseIds } = AcademicRecordsService.classifyResults(results));
  } catch (error) {
    if (error.statusCode !== 409) throw error;
    recordsValid = false;
    addIssue(issues, "ACADEMIC_RECORDS_INVALID", error.message);
  }

  const scheduleCourseIds = new Set();
  const courseEntryById = new Map();
  const assignedSlots = [];

  for (const entry of populated.courses || []) {
    const course = entry.course;
    const courseId = idOf(course);
    if (!course) {
      addIssue(issues, "COURSE_MISSING", "A selected schedule entry references a missing course.");
      continue;
    }
    if (scheduleCourseIds.has(courseId)) {
      addIssue(issues, "DUPLICATE_COURSE", `${course.courseCode} appears more than once in the draft.`, { courseId });
    }
    scheduleCourseIds.add(courseId);
    courseEntryById.set(courseId, entry);

    if (recordsValid && passedCourseIds.has(courseId)) {
      addIssue(issues, "COMPLETED_COURSE_SELECTED", `${course.courseCode} is already recorded as passed.`, { courseId, courseCode: course.courseCode });
    }

    const offering = entry.offering;
    if (!offering) {
      addIssue(issues, "OFFERING_MISSING", `${course.courseCode} has no course offering in the selected term.`, { courseId, courseCode: course.courseCode });
      continue;
    }
    if (idOf(offering.academicTerm) !== idOf(term._id)) {
      addIssue(issues, "OFFERING_TERM_MISMATCH", `${course.courseCode} is linked to an offering from a different term.`, { courseId, courseCode: course.courseCode });
    }
    if (idOf(offering.course) !== courseId) {
      addIssue(issues, "OFFERING_COURSE_MISMATCH", `${course.courseCode} is linked to an offering for a different course.`, { courseId, courseCode: course.courseCode });
    }
    if (offering.publicationStatus !== "Published") {
      addIssue(issues, "OFFERING_UNPUBLISHED", `${course.courseCode} does not have a published offering for the selected term.`, { courseId, courseCode: course.courseCode });
    }
    if (!Array.isArray(course.offeringSeason) || !course.offeringSeason.includes(term.season)) {
      addIssue(issues, "COURSE_NOT_OFFERED_IN_SEASON", `${course.courseCode} is not offered in the selected ${term.season} season.`, { courseId, courseCode: course.courseCode });
    }
    // The student's major in their current semester or an earlier one: a retake, or a course skipped earlier
    // because a prerequisite was missing (req 70). A later semester's course is not open to them.
    if (!AdvisingScheduleService.openToStudent(offering.eligibleGroups, student)
      || !(course.facultyMajor || []).includes(student.major)) {
      addIssue(issues, "COURSE_GROUP_INELIGIBLE", `${course.courseCode} is not offered for this student's major and semester.`, { courseId, courseCode: course.courseCode });
    }

    const prerequisites = (course.prerequisites || []).filter((prerequisite) => prerequisite?._id);
    const storedPrerequisites = storedPrerequisiteIds.get(courseId) || [];
    if (prerequisites.length !== storedPrerequisites.length) {
      addIssue(issues, "PREREQUISITE_REFERENCE_MISSING", `${course.courseCode} has a prerequisite reference that cannot be resolved.`, { courseId, courseCode: course.courseCode });
    }
    if (recordsValid) {
      for (const prerequisite of prerequisites) {
        if (!passedCourseIds.has(String(prerequisite._id))) {
          addIssue(issues, "PREREQUISITE_UNMET", `${course.courseCode} has an unmet prerequisite: ${prerequisite.courseCode}.`, {
            courseId,
            courseCode: course.courseCode,
            prerequisiteCourseId: prerequisite._id,
            prerequisiteCourseCode: prerequisite.courseCode,
          });
        }
      }
    }

    const offeringSlots = offering.slots || [];
    const hasLectureSessions = offeringSlots.some((slot) => slot.type === "Lecture");
    const slotById = new Map(offeringSlots.map((slot) => [String(slot._id), slot]));
    const validRefs = [];
    const seenSlotIds = new Set();
    for (const assigned of entry.slots || []) {
      const slotId = idOf(assigned.slotId);
      if (!slotId || seenSlotIds.has(slotId)) {
        addIssue(issues, "SLOT_REFERENCE_INVALID", `${course.courseCode} has an empty or duplicate assigned slot reference.`, { courseId, courseCode: course.courseCode });
        continue;
      }
      seenSlotIds.add(slotId);
      const slot = slotById.get(slotId);
      if (!slot) {
        addIssue(issues, "SLOT_NOT_IN_OFFERING", `${course.courseCode} references a slot that is not in its offering.`, { courseId, courseCode: course.courseCode, slotId });
        continue;
      }
      if (slot.type !== assigned.type) {
        addIssue(issues, "SLOT_TYPE_MISMATCH", `${course.courseCode} has a slot reference with the wrong component type.`, { courseId, courseCode: course.courseCode, slotId });
        continue;
      }
      // Same rule for the lecture group: a retake joins the lecture group of the course's own semester.
      if (slot.type === "Lecture" && !AdvisingScheduleService.openToStudent(slot.eligibleGroups, student)) {
        addIssue(issues, "LECTURE_GROUP_INELIGIBLE", `${course.courseCode}'s assigned lecture group is not available to this student's major and semester.`, { courseId, courseCode: course.courseCode, slotId });
      }
      if (!isValidTimeRange(slot)) {
        addIssue(issues, "SLOT_TIME_INVALID", `${course.courseCode} has an assigned slot with invalid day or time data.`, { courseId, courseCode: course.courseCode, slotId });
      } else {
        assignedSlots.push({ courseId, courseCode: course.courseCode, slotId, slot });
      }
      if (!Number.isFinite(slot.maxCapacity) || !Number.isFinite(slot.assignedCount)
        || !Number.isFinite(slot.remainingCapacity)
        || slot.maxCapacity < 0 || slot.assignedCount < 1
        || slot.assignedCount > slot.maxCapacity
        || slot.remainingCapacity !== slot.maxCapacity - slot.assignedCount) {
        addIssue(issues, "CAPACITY_INVALID", `${course.courseCode} has an assigned slot with inconsistent capacity counts.`, { courseId, courseCode: course.courseCode, slotId });
      }
      validRefs.push({ assigned, slot });
    }

    const componentTypes = [...new Set(offeringSlots.map((slot) => slot.type).filter(Boolean))];
    if (!componentTypes.length) {
      addIssue(issues, "REQUIRED_SLOTS_MISSING", `${course.courseCode} has no lecture, tutorial or lab slots in its offering.`, { courseId, courseCode: course.courseCode });
    }

    const lectureGroups = new Set(validRefs.filter(({ slot }) => slot.type === "Lecture").map(({ slot }) => slot.groupNumber));
    for (const type of componentTypes) {
      const assignedForType = validRefs.filter(({ slot }) => slot.type === type);
      const selectedGroups = new Set(assignedForType.map(({ slot }) => slot.groupNumber));
      if (!selectedGroups.size) {
        addIssue(issues, "REQUIRED_SLOT_MISSING", `${course.courseCode} is missing its ${type.toLowerCase()} assignment.`, { courseId, courseCode: course.courseCode, component: type });
        continue;
      }
      if (selectedGroups.size > 1) {
        addIssue(issues, "MULTIPLE_COMPONENT_GROUPS", `${course.courseCode} has more than one ${type.toLowerCase()} group assigned.`, { courseId, courseCode: course.courseCode, component: type });
        continue;
      }

      const selectedGroup = [...selectedGroups][0];
      const selectedLectureGroup = lectureGroups.size === 1 ? [...lectureGroups][0] : null;
      if (type !== "Lecture" && hasLectureSessions && selectedLectureGroup === null) {
        addIssue(issues, "LECTURE_GROUP_REQUIRED", `${course.courseCode} needs one lecture group before its ${type.toLowerCase()} group can be validated.`, { courseId, courseCode: course.courseCode, component: type });
        continue;
      }
      const expectedSessions = offeringSlots.filter((slot) =>
        slot.type === type
        && slot.groupNumber === selectedGroup
        && (type === "Lecture" || !hasLectureSessions || slot.lectureGroup === selectedLectureGroup)
      );
      if (!expectedSessions.length) {
        addIssue(issues, "COMPONENT_GROUP_INCOMPATIBLE", `${course.courseCode}'s selected ${type.toLowerCase()} group does not match the selected lecture group.`, { courseId, courseCode: course.courseCode, component: type });
        continue;
      }
      const assignedIds = new Set(assignedForType.map(({ slot }) => String(slot._id)));
      const missing = expectedSessions.filter((slot) => !assignedIds.has(String(slot._id)));
      if (missing.length) {
        addIssue(issues, "REQUIRED_SLOT_MISSING", `${course.courseCode} is missing one or more weekly ${type.toLowerCase()} sessions from its selected group.`, {
          courseId,
          courseCode: course.courseCode,
          component: type,
          slotIds: missing.map((slot) => slot._id),
        });
      }
    }
  }

  // Only the mandatory courses this term offers must be in the draft; a failed course with no published offering
  // this term (e.g. Spring-only in Winter) can't be taken now, so it is a note, not a blocking issue.
  let mandatoryCandidates = [];
  if (recordsValid) {
    try {
      const mandatory = await AdvisingScheduleService.mandatoryForTerm(student._id, term._id);
      mandatoryCandidates = mandatory.offered;
      for (const candidate of mandatory.notOffered) {
        addNote(issues, "MANDATORY_COURSE_NOT_OFFERED", `${candidate.course.courseCode} is mandatory but has no published offering in ${term.season} ${term.year}, so it is due in a later term that offers it.`, {
          courseId: String(candidate.course._id),
          courseCode: candidate.course.courseCode,
        });
      }
    } catch (error) {
      if (error.statusCode !== 409) throw error;
      addIssue(issues, "MANDATORY_COURSES_INVALID", error.message);
    }
  }
  for (const candidate of mandatoryCandidates) {
    const courseId = String(candidate.course._id);
    const entry = courseEntryById.get(courseId);
    if (!entry || entry.isMandatory !== true) {
      addIssue(issues, "MANDATORY_COURSE_MISSING", `${candidate.course.courseCode} must be selected as a mandatory course.`, {
        courseId,
        courseCode: candidate.course.courseCode,
      });
    }
  }

  for (let i = 0; i < assignedSlots.length; i += 1) {
    for (let j = i + 1; j < assignedSlots.length; j += 1) {
      const a = assignedSlots[i];
      const b = assignedSlots[j];
      if (a.slot.day === b.slot.day && a.slot.startTime < b.slot.endTime && b.slot.startTime < a.slot.endTime) {
        addIssue(issues, "TIMETABLE_CLASH", `${a.courseCode} and ${b.courseCode} have overlapping assigned sessions.`, {
          courseIds: [a.courseId, b.courseId],
          courseCodes: [a.courseCode, b.courseCode],
          slotIds: [a.slotId, b.slotId],
          day: a.slot.day,
        });
      }
    }
  }

  let creditHours = null;
  try {
    const summary = await AdvisingScheduleService.creditHoursSummary(student, schedule);
    creditHours = {
      selectedCreditHours: summary.selectedCreditHours,
      allowedCreditHours: summary.allowedCreditHours,
      extraCreditHours: summary.extraCreditHours,
      remainingCreditHours: summary.remainingCreditHours,
      maximumCreditHours: summary.maximumCreditHours,
    };
    if (summary.selectedCreditHours > summary.allowedCreditHours + summary.extraCreditHours
      || summary.selectedCreditHours > summary.maximumCreditHours) {
      addIssue(issues, "CREDIT_HOURS_EXCEEDED", "Selected courses exceed the allowed and activated extra credit hours.", creditHours);
    }
  } catch (error) {
    if (error.statusCode !== 409) throw error;
    addIssue(issues, "CREDIT_HOURS_INVALID", error.message);
  }

  // req 60: the bachelor project needs an eligible student, and in its own term at most four courses
  // (two core, two humanities). The extra-hours side is covered by CREDIT_HOURS_EXCEEDED above.
  if (populated.bachelorProject?.included) {
    const eligibility = await BachelorProjectService.eligibilityFor(student);
    if (!eligibility?.eligible) {
      addIssue(issues, "BACHELOR_NOT_ELIGIBLE", `The bachelor project is on this draft but the student is not eligible. ${eligibility?.summary || ""}`.trim());
    }
    if (AdvisingScheduleService.projectThisTerm(populated, term)) {
      const courses = (populated.courses || []).map((entry) => entry.course).filter(Boolean);
      for (const problem of BachelorProjectService.projectCourseProblems(courses)) {
        addIssue(issues, "BACHELOR_COURSE_LIMIT", problem);
      }
    }
  }

  // Valid when nothing blocks; notes (blocking: false) are listed but don't count.
  return { isValid: !issues.some((issue) => issue.blocking), issues, creditHours };
}

module.exports = { validate };
