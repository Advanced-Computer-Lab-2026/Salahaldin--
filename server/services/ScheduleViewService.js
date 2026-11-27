/**
 * services/ScheduleViewService.js
 *
 * Read-only weekly schedule view for req 31. The same response also carries
 * what req 32 (registered courses + credit hours + total) and req 33 (a
 * course's lecture/tutorial/lab details) need, so those can reuse it.
 *
 * Never creates, assigns, processes or reopens anything.
 *
 * Visibility rules (req 31):
 *  - Normal Student: only their own schedule.
 *  - Advising Student: only their own, and only once an Advisor/Coordinator has
 *    marked it Ready for Student Review (or later). Incomplete drafts are hidden
 *    and answered with the same 404 as "no schedule", so existence is not leaked.
 *  - Advisor / Coordinator / Administrator: any student's schedule, read-only.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
// The next four are required so Mongoose has the models registered for populate().
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const WorkflowStatusService = require("./WorkflowStatusService");

const DAY_ORDER = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const SLOT_TYPE_ORDER = { Lecture: 0, Tutorial: 1, Lab: 2 };

// Advising statuses an Advising Student may see. "Not Started", "Draft" and
// "Reopened" stay hidden: req 82 says reopening hides the schedule from the
// student until it is marked Ready for Student Review again.
const STUDENT_VISIBLE_STATUSES = [
  "Ready for Student Review",
  "Change Request Pending",
  "Pending Approval",
  "Awaiting Payment Choice",
  "Deferred to Next Installment",
  "Ready to Process",
  "Processed",
];

const KINDS = {
  normal: { Model: NormalStudentSchedule, studentRole: "NormalStudent" },
  advising: { Model: AdvisingStudentSchedule, studentRole: "AdvisingStudent" },
};

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

/**
 * @param {object} opts
 * @param {object} opts.viewer          req.user
 * @param {string} opts.studentId       target student's User _id
 * @param {string} [opts.academicTermId] optional; defaults to the current term
 *   (WorkflowStatusService.getCurrentTerm: the latest term that has already started)
 * @param {"normal"|"advising"} opts.kind
 */
async function getWeeklySchedule({ viewer, studentId, academicTermId, kind }) {
  const config = KINDS[kind];
  if (!config) throw new Error(`Unknown schedule kind: ${kind}`);

  if (typeof studentId !== "string" || !mongoose.isObjectIdOrHexString(studentId)) {
    fail(400, "Invalid studentId");
  }
  if (
    academicTermId !== undefined &&
    (typeof academicTermId !== "string" || !mongoose.isObjectIdOrHexString(academicTermId))
  ) {
    fail(400, "Invalid academicTermId");
  }

  // Students may only look at their own schedule
  const viewerIsStudent = viewer.role === config.studentRole;
  if (viewerIsStudent && String(viewer._id) !== studentId.toLowerCase()) {
    fail(403, "You may only view your own schedule");
  }

  const student = await User.findById(studentId).select("fullName studentId role").lean();
  if (!student || student.role !== config.studentRole) fail(404, "Student not found");

  // Without an explicit term, show the CURRENT term's schedule (same rule as the students directory,
  // req 6), not the latest one: next term's drafts must not replace this term's schedule.
  let termId = academicTermId;
  if (!termId) {
    const currentTerm = await WorkflowStatusService.getCurrentTerm();
    if (!currentTerm) fail(404, "No schedule available");
    termId = currentTerm._id;
  }
  const filter = { student: studentId, academicTerm: termId };

  let schedules = await config.Model.find(filter)
    .populate({ path: "academicTerm", select: "year season termStart" })
    .populate({ path: "courses.course", select: "courseCode courseName creditHours courseType" })
    .populate({ path: "courses.offering", select: "course academicTerm slots" })
    .lean();

  // Hide incomplete drafts from the Advising Student themself
  if (viewerIsStudent && kind === "advising") {
    schedules = schedules.filter((s) => STUDENT_VISIBLE_STATUSES.includes(s.status));
  }
  schedules = schedules.filter((s) => s.academicTerm); // term no longer exists
  if (!schedules.length) fail(404, "No schedule available");

  // All schedules here are for one term; if there were ever two, show the most recently updated one.
  const termTime = (s) => new Date(s.academicTerm.termStart || 0).getTime();
  schedules.sort(
    (a, b) => termTime(b) - termTime(a) || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
  );

  return buildView(student, schedules[0], kind);
}

function buildView(student, schedule, kind) {
  const weekly = Object.fromEntries(DAY_ORDER.map((d) => [d, []]));
  let totalCreditHours = 0;

  const courses = (schedule.courses || []).map((entry) => {
    if (!entry.course || !entry.offering) {
      fail(409, "Schedule references a missing course or offering");
    }

    const slots = (entry.slots || [])
      .map((ref) => {
        const slot = (entry.offering.slots || []).find((s) => String(s._id) === String(ref.slotId));
        if (!slot || slot.type !== ref.type) {
          fail(409, "Schedule references a missing or mismatched slot");
        }
        return {
          slotId: slot._id,
          type: slot.type,
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room,
        };
      })
      .sort((a, b) => (SLOT_TYPE_ORDER[a.type] ?? 9) - (SLOT_TYPE_ORDER[b.type] ?? 9));

    slots.forEach((slot) => {
      (weekly[slot.day] ??= []).push({
        courseCode: entry.course.courseCode,
        courseName: entry.course.courseName,
        ...slot,
      });
    });

    totalCreditHours += entry.course.creditHours || 0;

    return {
      course: {
        _id: entry.course._id,
        courseCode: entry.course.courseCode,
        courseName: entry.course.courseName,
        creditHours: entry.course.creditHours,
        ...(kind === "advising" ? { courseType: entry.course.courseType ?? null } : {}),
      },
      ...(kind === "advising" ? { isMandatory: entry.isMandatory ?? null } : {}),
      slots,
    };
  });

  Object.values(weekly).forEach((list) =>
    list.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)))
  );

  return {
    student: { _id: student._id, fullName: student.fullName, studentId: student.studentId },
    academicTerm: {
      _id: schedule.academicTerm._id,
      year: schedule.academicTerm.year,
      season: schedule.academicTerm.season,
    },
    status: schedule.status,
    isFinal: kind === "normal" ? true : schedule.status === "Processed",
    ...(kind === "normal"
      ? { groupNumber: schedule.groupNumber ?? null }
      : {
          version: schedule.version ?? 0,
          bachelorProject: schedule.bachelorProject ?? { included: false },
          // req 80-82: when this version was marked Ready for Student Review and when it was processed (null until
          // then; a reopen clears both), for "Ready since ..." and "Processed on ...".
          readyForReviewAt: schedule.readyForReviewAt ?? null,
          studentConfirmedAt: schedule.studentConfirmedAt ?? null,
          processedAt: schedule.processedAt ?? null,
        }),
    courses,
    totalCreditHours,
    weekly,
  };
}

// req 36: the complete weekly view of one Normal Student's schedule WITHOUT who it belongs to, so another student can
// see the schedule a swap request offers while the requester stays anonymous. Same shape as getWeeklySchedule's
// view minus `student`. null when the schedule (or its term) no longer exists.
async function anonymousNormalView(scheduleId) {
  const schedule = await NormalStudentSchedule.findById(scheduleId)
    .populate({ path: "academicTerm", select: "year season termStart" })
    .populate({ path: "courses.course", select: "courseCode courseName creditHours courseType" })
    .populate({ path: "courses.offering", select: "course academicTerm slots" })
    .lean();
  if (!schedule || !schedule.academicTerm) return null;
  const { student, ...view } = buildView({}, schedule, "normal");
  return view;
}

module.exports = { getWeeklySchedule, anonymousNormalView };
