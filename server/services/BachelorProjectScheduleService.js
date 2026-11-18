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

// The bachelor project is taken in semester 8, 9 or 10. The semester it is taken in: the student's current semester
// when it is in the draft's own season, else the next semester (the other season is the following term).
const PROJECT_SEMESTERS = [8, 9, 10];
function semesterProblem(student, term, season) {
  if (!Number.isInteger(student.currentSemester)) return "The student's current semester is not known, so the bachelor project cannot be placed";
  const semester = student.currentSemester + (season === term.season ? 0 : 1);
  if (PROJECT_SEMESTERS.includes(semester)) return null;
  return `The bachelor project is taken in semester 8, 9 or 10; in ${season} the student would be in semester ${semester}`;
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
  else {
    const semester = semesterProblem(student, term, schedule.bachelorProject.season);
    if (semester) errors.push(semester);
  }
  if (!(await eligibilityFor(student)).eligible) errors.push("The student is not eligible for the bachelor project");
  errors.push(...await courseProblems(schedule, term));
  if (thisTerm(schedule, term)) {
    // The courses taken with the project are extra hours: each needs activated (approved, then paid or deferred)
    // extra hours covering it. The same rule the rest of the draft uses (AdvisingScheduleService.activeExtraHours).
    // Extra-hours requests have no term of their own, so a term filter here would never match anything.
    const { byCourse: coverage } = await require("./AdvisingScheduleService").activeExtraHours(student._id);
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
  if (included) {
    const semester = semesterProblem(student, term, season);
    if (semester) throw httpError(409, semester);
    if (!(await eligibilityFor(student)).eligible) throw httpError(409, "Student is not eligible for the bachelor project");
  }
  schedule.bachelorProject = included ? { included, season } : { included: false };
  await assertCourseLimits(schedule, term, schedule.courses);
  const updated = await Schedule.findOneAndUpdate({ _id: schedule._id, updatedAt: schedule.updatedAt, status: schedule.status },
    { $set: { bachelorProject: schedule.bachelorProject } }, { returnDocument: "after", runValidators: true });
  if (!updated) throw httpError(409, "Schedule changed; reload before editing the bachelor project");
  return updated;
}

module.exports = { eligibilityFor, thisTerm, semesterProblem, courseProblems, assertCourseLimits, validationIssues, setBachelorProject };
