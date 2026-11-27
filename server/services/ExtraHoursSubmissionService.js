/** Requirement 83: an Advisor requests extra credit hours for an advising student. */
const { Request, Schedule, User, Eligibility, Notifications, httpError, requireObjectId, transaction, event } = require("./ExtraHoursWorkflowCommonService");
const { allowanceFor } = require("./CreditHoursService");

async function submit(user, body) {
  if (user.role !== "Advisor") throw httpError(403, "Only Advisors may submit extra-hours requests");
  requireObjectId(body?.student, "student ID");
  if (!Array.isArray(body.courses) || !body.courses.length) throw httpError(400, "courses must be a nonempty array");
  for (const item of body.courses) {
    requireObjectId(item?.course, "course ID");
    if (!Number.isFinite(item.hours) || item.hours <= 0) throw httpError(400, "Requested hours must be positive numbers");
  }
  const Advising = require("./AdvisingScheduleService");
  const student = await Advising.readStudent(body.student);
  Advising.assertCanEdit(user, student);
  // Probation first: it rules the student out whatever their draft holds (evaluate checks it again in the transaction).
  if (allowanceFor(student).onProbation) throw httpError(409, "Probation students cannot receive extra hours");
  const selected = await Advising.readSelectedDraft(student, body.academicTermId);
  const result = await transaction(async session => {
    const schedule = await Schedule.findOne({ _id: selected.schedule._id, status: { $in: ["Draft", "Reopened"] } }).session(session);
    if (!schedule) throw httpError(409, "Draft changed; reload before submitting");
    const currentStudent = await User.findById(student._id).session(session).lean();
    Advising.assertCanEdit(user, currentStudent);
    const calculated = await Eligibility.evaluate({ studentId: student._id, schedule, term: selected.term, courses: body.courses, session });
    const request = new Request({ student: student._id, requestedBy: user._id, academicTerm: selected.term._id,
      schedule: schedule._id, scheduleStatusBefore: schedule.status, courses: calculated.courses,
      itemizedCost: calculated.itemizedCost, totalCost: calculated.totalCost, eligibilityChecks: calculated.eligibilityChecks });
    request.events.push(event("Submitted", user, request)); // req 95: the first entry of the status history
    await request.save({ session });
    // The draft stays editable (Draft/Reopened): a pending request only blocks processing (req 81) and the use of
    // the requested hours (req 87, 91, 92). The workflow status shows "Pending Approval" from the request itself.
    return request;
  });
  await Notifications.notifyExtraHoursActionRequired(student.fullName);
  return result;
}

module.exports = { submit };
