/**
 * services/ExamPublishService.js
 *
 * Publishing an exam period's timetable (exam timetabling, req TBD (exams), step 7): students see their exams only
 * once the Administrator publishes it. Each publish adds 1 to the period's revision (the "V3" printed on the
 * timetable) and tells every student who sits something in the period, second-chance students included.
 *
 * After a publish, a move or a second-chance list change keeps the period Published and adds 1 to the revision
 * (ExamPeriodService.bumpPublishedRevision); only the students of that exam are told. A confirmed period edit, NoExam
 * change or regenerate sends it back to Generated, and it must be published again.
 *
 * Deliverable: publish(periodId, { confirm }), studentsOfPeriod(ctx).
 */

const mongoose = require("mongoose");
const ExamPeriod = require("../models/ExamPeriod");
const Exam = require("../models/Exam");
const { examDays, dayKey } = require("./ExamPeriodService");
const { placement } = require("./ExamConflictService");
const { loadPeriodContext } = require("./ExamTimetableService");
const { notifyExamTimetablePublished } = require("./NotificationService");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// Every student who sits an exam or a second-chance midterm in the period's timetable (live rosters). Pure.
function studentsOfPeriod({ period, exams, rosters }) {
  const validDays = new Set(examDays(period).map(dayKey));
  const students = new Set();
  for (const exam of exams) {
    const where = placement(exam, period, validDays);
    if (!where) continue;
    for (const student of rosters.get(String(exam.offering?._id ?? exam.offering)) || []) students.add(String(student));
    if (where.secondChanceSession !== null) for (const entry of exam.secondChance.students) students.add(String(entry.student));
  }
  return [...students];
}

// POST /examPeriods/:id/publish { confirm? }. Returns { notified } or null when the period does not exist.
async function publish(periodId, { confirm = false } = {}) {
  if (!mongoose.isValidObjectId(periodId)) throw httpError(400, "Invalid exam period id");
  const period = await ExamPeriod.findById(periodId).select("status revision").lean();
  if (!period) return null;
  if (period.status === "Draft") throw httpError(409, "Generate the timetable before publishing it.");
  if (period.status === "Published") throw httpError(409, `This timetable is already published (V${period.revision}). Changes made since then are already live.`);
  const unplaced = await Exam.countDocuments({ examPeriod: period._id, status: "Unplaced" });
  if (unplaced > 0 && !confirm) {
    const count = unplaced === 1 ? "1 exam has" : `${unplaced} exams have`;
    throw httpError(409, `${count} no place in the timetable, so students won't see them. Send confirm: true to publish anyway.`);
  }

  // Only from the state read above, so two publishes at once give one revision.
  const updated = await ExamPeriod.findOneAndUpdate(
    { _id: period._id, status: period.status, revision: period.revision },
    { $set: { status: "Published", publishedAt: new Date() }, $inc: { revision: 1 } },
    { new: true }
  )
    .select("revision")
    .lean();
  if (!updated) throw httpError(409, "Someone else changed this period just now. Reload and try again.");

  const ctx = await loadPeriodContext(period._id);
  const students = studentsOfPeriod(ctx);
  if (students.length > 0) await notifyExamTimetablePublished(students, ctx.term, ctx.period.kind, updated.revision, updated.revision > 1);
  return { notified: students.length };
}

module.exports = { publish, studentsOfPeriod };
