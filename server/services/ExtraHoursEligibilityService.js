/** Req 83/87: authoritative eligibility and price snapshots, shared at submission and approval. */
const User = require("../models/User");
const Course = require("../models/Course");
const Offering = require("../models/CourseOffering");
const Transcript = require("../models/TranscriptEntry");
const Plan = require("../models/GraduationPlan");
const Term = require("../models/AcademicTerm");
const Request = require("../models/ExtraHoursRequest");
const Allowance = require("./CreditHoursService");
const Records = require("./AcademicRecordsService");
const { httpError, requireObjectId } = require("./RequestReviewService");

async function evaluate({ studentId, schedule, term, courses, session, excludingRequestId, now = new Date() }) {
  const student = await User.findOne({ _id: studentId, role: "AdvisingStudent", isActive: true }).session(session).lean();
  if (!student) throw httpError(404, "Active advising student not found");
  const allowance = Allowance.allowanceFor(student);
  if (allowance.onProbation) throw httpError(409, "Probation students cannot receive extra hours");
  if (!Number.isFinite(allowance.allowedHours)) throw httpError(409, "Student allowance cannot be calculated");
  if (!Array.isArray(courses) || !courses.length) throw httpError(400, "courses must be a nonempty array");
  for (const item of courses) {
    if (!item || typeof item !== "object") throw httpError(400, "Each course must contain a course ID and hours");
    requireObjectId(item.course, "course ID");
    if (!Number.isFinite(item.hours) || item.hours <= 0) throw httpError(400, "Requested hours must be positive numbers");
  }
  const ids = courses.map(c => c.course.toLowerCase());
  if (new Set(ids).size !== ids.length) throw httpError(400, "Duplicate requested courses");
  const records = await Transcript.find({ student: studentId }).session(session).populate("course").lean();
  const { passedCourseIds, byCourse } = Records.classifyResults(records);
  const catalogue = await Course.find({ _id: { $in: [...ids, ...schedule.courses.map(c => c.course)] } }).session(session).lean();
  const byId = new Map(catalogue.map(c => [String(c._id), c]));
  let selectedHours = 0;
  for (const entry of schedule.courses) {
    const course = byId.get(String(entry.course));
    if (!course || !Number.isFinite(course.creditHours) || course.creditHours <= 0) throw httpError(409, "Draft course has missing or invalid credit hours");
    selectedHours += course.creditHours;
  }
  const offers = await Offering.find({ academicTerm: term._id, course: { $in: ids }, publicationStatus: "Published" }).session(session).lean();
  const project = schedule.bachelorProject?.included && schedule.bachelorProject.season === term.season;
  if (project) {
    const projectedIds = new Set([...ids, ...schedule.courses.map(c => String(c.course))]);
    const projected = [...projectedIds].map(id => byId.get(id));
    if (projected.some(c => !c)) throw httpError(409, "Bachelor-project course reference is missing");
    if (projected.length > 4 || projected.filter(c => c.courseType === "Core").length > 2
      || projected.filter(c => c.courseType === "Huma").length > 2
      || projected.some(c => !["Core", "Huma"].includes(c.courseType))) {
      throw httpError(409, "Requested courses exceed bachelor-project accompaniment limits");
    }
  }
  const normalized = [], itemizedCost = [];
  for (const item of courses) {
    const id = item.course.toLowerCase(), course = byId.get(id), matching = offers.filter(o => String(o.course) === id);
    if (!course) throw httpError(404, "Requested course not found");
    if (passedCourseIds.has(id)) throw httpError(409, "A passed course cannot be requested again");
    if (!Number.isFinite(course.creditHours) || course.creditHours <= 0 || item.hours !== course.creditHours) throw httpError(400, "Requested hours must equal the course's recorded credit hours");
    if (!course.facultyMajor.includes(student.major) || !course.offeringSeason.includes(term.season)) throw httpError(409, "Course is not offered for this student's major and season");
    if (matching.length !== 1) throw httpError(409, "Each requested course must have exactly one published offering in the selected term");
    if (!matching[0].eligibleGroups.some(g => g.major === student.major && Number.isInteger(g.semester) && g.semester <= student.currentSemester)) throw httpError(409, "Course offering is not open to this student's semester");
    if (course.prerequisites.some(p => !passedCourseIds.has(String(p)))) throw httpError(409, "A requested course has an unmet or missing prerequisite");
    if (!project && schedule.courses.some(c => String(c.course) === id)) throw httpError(409, "Course is already in the draft");
    const costType = byCourse.has(id) ? "Repeated" : "New";
    const ratePerHour = costType === "Repeated" ? 1000 : 800;
    normalized.push({ course: course._id, hours: item.hours, costType });
    itemizedCost.push({ course: course._id, hours: item.hours, ratePerHour, subtotal: item.hours * ratePerHour });
  }
  const active = await Request.find({ student: studentId, coordinatorDecision: "Approved",
    settlementStatus: { $in: ["Paid", "Deferred to Next Installment"] },
    ...(excludingRequestId ? { _id: { $ne: excludingRequestId } } : {}),
  }).session(session).lean();
  // Legacy requests without a term cannot safely be assumed to cover this term.
  if (active.some(r => !r.academicTerm)) throw httpError(409, "An active legacy request has no academic term; reconcile it before requesting more hours");
  if (active.some(r => String(r.academicTerm) === String(term._id) && r.courses.some(c => ids.includes(String(c.course))))) throw httpError(409, "Requested course already has activated extra hours in this term");
  const pending = await Request.exists({ student: studentId, coordinatorDecision: { $in: ["Pending", "Approved"] },
    settlementStatus: { $nin: ["Paid", "Deferred to Next Installment", "Cancelled", "Refunded"] },
    ...(excludingRequestId ? { _id: { $ne: excludingRequestId } } : {}),
  }).session(session);
  if (pending) throw httpError(409, "Another live extra-hours request must be settled or withdrawn first");
  // Extra hours are the hours above the allowance: a course that still fits in what is left of it is added to the
  // draft directly, free (the request form only offers courses that don't fit). With the bachelor project taken in
  // this term every course taken with it is extra hours (req 60), so this does not apply then.
  if (!project) {
    const remaining = Math.max(allowance.allowedHours - selectedHours, 0);
    const fits = normalized.filter(c => c.hours <= remaining).map(c => byId.get(String(c.course)).courseCode);
    if (fits.length) {
      const one = fits.length === 1;
      throw httpError(409, `${fits.join(", ")} ${one ? "fits" : "fit"} within the student's remaining allowance (${remaining} of ${allowance.allowedHours} hours left): add ${one ? "it" : "them"} to the draft directly. Extra hours are only for hours above the allowance.`);
    }
  }
  const added = normalized.filter(c => !schedule.courses.some(e => String(e.course) === String(c.course))).reduce((n,c) => n+c.hours,0);
  const totalHours = selectedHours + added;
  if (totalHours > 34) throw httpError(409, "Total credit hours cannot exceed 34");
  let graduatingWithinYear = false;
  if (totalHours > allowance.allowedHours + 3) {
    // User-confirmed rule: an Accepted plan must finish all remaining course terms within one year.
    const plans = await Plan.find({ student: studentId, status: "Accepted" }).session(session).lean();
    if (plans.length > 1) throw httpError(409, "Multiple accepted graduation plans require reconciliation");
    const plan = plans[0];
    if (plan?.courseAssignments.length) {
      const terms = await Term.find({ _id: { $in: plan.courseAssignments.map(a => a.academicTerm) } }).session(session).lean();
      const end = new Date(now); end.setUTCFullYear(end.getUTCFullYear()+1);
      const termsById = new Map(terms.map(t => [String(t._id),t]));
      const dates = plan.courseAssignments.filter(a => !passedCourseIds.has(String(a.course))).map(a => termsById.get(String(a.academicTerm))?.termEnd);
      graduatingWithinYear = dates.length > 0 && dates.every(d => d && Number.isFinite(new Date(d).getTime()) && new Date(d) >= now && new Date(d) <= end);
    }
    if (!graduatingWithinYear) throw httpError(409, "More than three extra hours requires an accepted plan finishing within one year");
  }
  return { student, courses: normalized, itemizedCost, totalCost: itemizedCost.reduce((n,c)=>n+c.subtotal,0),
    eligibilityChecks: [
      { rule: "Not on probation", passed: true }, { rule: "Maximum 34 total hours", passed: true, detail: `${totalHours} hours` },
      { rule: "Extra-hours allowance", passed: true, detail: graduatingWithinYear ? "Accepted graduation plan within one year" : "Within standard allowance plus three hours" },
      { rule: "Course eligibility", passed: true, detail: "Major, season, offering, prerequisites and attempts checked" },
    ] };
}
module.exports = { evaluate };
