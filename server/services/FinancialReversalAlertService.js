/**
 * services/FinancialReversalAlertService.js
 *
 * Req 120: Coordinators are notified when a financial reversal requires action.
 *
 * No requirement lets anyone ask for a reversal: req 102 is the Coordinator doing it. The team's reading is that a
 * reversal requires action when a student has paid for (or deferred) extra hours they no longer have:
 *   - an approved extra-hours request is Paid or Deferred to Next Installment, so its hours are active;
 *   - and one of its courses has just left the student's unprocessed draft through something other than req 102:
 *     an Advisor or Coordinator removing a non-mandatory course (req 72), re-selecting the mandatory courses
 *     (req 70) without it, or an approved mandatory-course removal (req 69).
 * The money is still taken (or still owed in the next installment), so a Coordinator must refund or cancel it with
 * req 102. Every active Coordinator gets one FinancialReversalActionRequired notification per such request.
 *
 * Called after the removal has been saved. It never throws: the removal already happened, so a failed alert is
 * logged and the caller's answer is unchanged (like NotificationService itself).
 */

const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const Course = require("../models/Course");
const User = require("../models/User");
const NotificationService = require("./NotificationService");

// The settlement statuses whose hours are active: the student paid, or owes it in the next installment.
const ACTIVE_SETTLEMENTS = ["Paid", "Deferred to Next Installment"];

/**
 * `courseIds` just left the draft(s) `scheduleIds` of `studentId`. Notifies the Coordinators for each approved, paid
 * or deferred extra-hours request of that student that covers one of those courses and belongs to one of those
 * drafts (or records no draft, as older requests may not). Returns the requests found.
 */
async function afterCoursesRemoved({ studentId, scheduleIds, courseIds }) {
  try {
    const removed = [...new Set((courseIds || []).map(String))];
    if (!studentId || removed.length === 0) return [];
    const requests = await ExtraHoursRequest.find({
      student: studentId,
      coordinatorDecision: "Approved",
      settlementStatus: { $in: ACTIVE_SETTLEMENTS },
      "courses.course": { $in: removed },
      schedule: { $in: [...(scheduleIds || []), null] }, // null also matches a request with no draft recorded
    })
      .select("courses settlementStatus totalCost")
      .lean();
    if (requests.length === 0) return [];

    const [student, courses] = await Promise.all([
      User.findById(studentId).select("fullName").lean(),
      Course.find({ _id: { $in: removed } }).select("courseCode").lean(),
    ]);
    const codeOf = new Map(courses.map((c) => [String(c._id), c.courseCode]));
    for (const request of requests) {
      const codes = (request.courses || [])
        .map((entry) => String(entry.course))
        .filter((id) => removed.includes(id))
        .map((id) => codeOf.get(id) || "A course");
      await NotificationService.notifyFinancialReversalActionRequired(student?.fullName || "a student", {
        courseCodes: [...new Set(codes)],
        settlementStatus: request.settlementStatus,
        amount: request.totalCost,
      });
    }
    return requests;
  } catch (error) {
    console.error("Failed to check removed courses for a financial reversal (req 120):", error);
    return [];
  }
}

module.exports = { afterCoursesRemoved, ACTIVE_SETTLEMENTS };
