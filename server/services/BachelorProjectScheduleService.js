/** Req 60: bachelor-project edits and invariants reused by draft validation. */
const Course = require("../models/Course");
const Schedule = require("../models/AdvisingStudentSchedule");
const Eligibility = require("./BachelorProjectService");
const Records = require("./AcademicRecordsService");
const { httpError } = require("./RequestReviewService");

async function eligibilityFor(student) {
  if (!["CS", "DMET"].includes(student.major)) throw httpError(409, "Bachelor-project eligibility requires a CS or DMET major");
  const [catalogue, results] = await Promise.all([
    Course.find({ facultyMajor: student.major }).lean(), Records.readResults(student._id),
  ]);
  return Eligibility.checkEligibility({ major: student.major, catalogue, results });
}

function thisTerm(schedule, term) {
  return schedule.bachelorProject?.included && schedule.bachelorProject.season === term.season;
}

async function courseProblems(schedule, term, entries = schedule.courses) {
  if (!thisTerm(schedule, term)) return [];
  const courses = await Course.find({ _id: { $in: entries.map(e => e.course) } }).lean();
  const errors = [];
  if (courses.length !== new Set(entries.map(e => String(e.course))).size) errors.push("A project course reference is missing");
  if (entries.length > 4) errors.push("At most four courses may accompany the bachelor project");
  if (courses.filter(c => c.courseType === "Core").length > 2) errors.push("At most two core courses may accompany the bachelor project");
  if (courses.filter(c => c.courseType === "Huma").length > 2) errors.push("At most two humanities may accompany the bachelor project");
  if (courses.some(c => !["Core", "Huma"].includes(c.courseType))) errors.push("Only core and humanities courses may accompany the bachelor project");
  return errors;
}

async function assertCourseLimits(schedule, term, entries) {
  const errors = await courseProblems(schedule, term, entries);
  if (errors.length) throw httpError(409, errors.join(". "));
}

async function validationIssues(student, term, schedule) {
  if (!schedule.bachelorProject?.included) return [];
  const errors = [];
  if (!["Winter", "Spring"].includes(schedule.bachelorProject.season)) errors.push("Bachelor-project season must be Winter or Spring");
  if (!(await eligibilityFor(student)).eligible) errors.push("The student is not eligible for the bachelor project");
  errors.push(...await courseProblems(schedule, term));
  if (thisTerm(schedule, term)) {
    // Only explicit same-term coverage counts for req 60. Shared legacy helpers are unchanged by request.
    const requests = await require("../models/ExtraHoursRequest").find({ student: student._id, academicTerm: term._id,
      coordinatorDecision: "Approved", settlementStatus: { $in: ["Paid", "Deferred to Next Installment"] } }).select("courses").lean();
    const coverage = new Map();
    for (const request of requests) for (const entry of request.courses) {
      if (!entry.course || !Number.isFinite(entry.hours) || entry.hours <= 0) throw httpError(409, "Activated project-course coverage is invalid");
      const key = String(entry.course); coverage.set(key, (coverage.get(key) || 0) + entry.hours);
    }
    const courses = await Course.find({ _id: { $in: schedule.courses.map(e => e.course) } }).lean();
    for (const course of courses) {
      if (!Number.isFinite(course.creditHours) || (coverage.get(String(course._id)) || 0) < course.creditHours) {
        errors.push(`${course.courseCode} must have paid or deferred extra-hours coverage with the bachelor project`);
      }
    }
  }
  return errors;
}

async function setBachelorProject({ user, studentId, academicTermId, included, season }) {
  if (typeof included !== "boolean" || (included && !["Winter", "Spring"].includes(season))) throw httpError(400, "included must be boolean; an included project requires Winter or Spring");
  const Advising = require("./AdvisingScheduleService");
  const student = await Advising.readStudent(studentId);
  Advising.assertCanEdit(user, student);
  const { term, schedule } = await Advising.readSelectedDraft(student, academicTermId);
  if (included && !(await eligibilityFor(student)).eligible) throw httpError(409, "Student is not eligible for the bachelor project");
  schedule.bachelorProject = included ? { included, season } : { included: false };
  await assertCourseLimits(schedule, term, schedule.courses);
  const updated = await Schedule.findOneAndUpdate({ _id: schedule._id, updatedAt: schedule.updatedAt, status: schedule.status },
    { $set: { bachelorProject: schedule.bachelorProject } }, { new: true, runValidators: true });
  if (!updated) throw httpError(409, "Schedule changed; reload before editing the bachelor project");
  return updated;
}

module.exports = { eligibilityFor, thisTerm, courseProblems, assertCourseLimits, validationIssues, setBachelorProject };
