/**
 * services/ExamScheduleService.js
 *
 * A student's own exams (exam timetabling, req TBD (exams), step 7): what /api/examSchedules/mine, its PDF and the
 * calendar exam sync show. Only a Published period is shown; before that the answer is 404 "Exam timetable not
 * published yet", which the page shows as an empty state.
 *
 * The rows come from the live rosters, like the Coordinator's grid: a course the student dropped after the publish
 * is gone from their list. In a Winter or Spring Final every final row also says when its second-chance midterm is
 * (secondChance: same day, the paired session, the same rooms), for a student who missed that course's midterm.
 * Nobody is listed for it, so it is not a row of its own. Each row carries the student's own flags, by the same rules
 * as the clash report: `clash` (another of their exams in the same session) and `overloadDay` (more exams that day
 * than the period allows). Students see room codes only, not seat counts.
 *
 * Deliverable: studentSittings(ctx, studentId) (pure), forStudent(student, { academicTerm, kind }, options), LABELS.
 */

const mongoose = require("mongoose");
const AcademicTerm = require("../models/AcademicTerm");
const ExamPeriod = require("../models/ExamPeriod");
const { examDays, dayKey, weekdayOf } = require("./ExamPeriodService");
const { placement, slotKey } = require("./ExamConflictService");
const { loadPeriodContext } = require("./ExamTimetableService");
const { getCurrentTerm } = require("./WorkflowStatusService");

const KINDS = ["Midterm", "Final"];
const LABELS = { Midterm: "Midterm exam", Final: "Final exam", SecondChance: "Second chance midterm" };
const sessionTimes = (period, session) => ({ startTime: period.sessions[session]?.startTime ?? null, endTime: period.sessions[session]?.endTime ?? null });
const NOT_PUBLISHED = "Exam timetable not published yet";

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const codesOf = (rooms) => (rooms || []).map(({ room }) => room?.code).filter(Boolean);

// The student's exams in the period, sorted by date then time:
// [{ examId, type: "Exam", label, course: { courseCode, courseName }, date, weekday, session, startTime, endTime,
//    rooms: [code], secondChance: { session, label, startTime, endTime, rooms: [code] } | null,
//    flags: { clash, overloadDay } }]. Pure: ctx is { period, exams, rosters }.
function studentSittings({ period, exams, rosters }, studentId) {
  const me = String(studentId);
  const validDays = new Set(examDays(period).map(dayKey));
  const rows = [];
  for (const exam of exams) {
    const where = placement(exam, period, validDays);
    if (!where) continue;
    const roster = rosters.get(String(exam.offering?._id ?? exam.offering));
    if (!roster?.has(me)) continue;
    const rooms = codesOf(exam.rooms);
    const sc = where.secondChanceSession;
    rows.push({
      examId: exam._id,
      type: "Exam",
      label: LABELS[period.kind],
      course: exam.course ? { courseCode: exam.course.courseCode, courseName: exam.course.courseName } : null,
      date: where.date,
      weekday: weekdayOf(`${where.date}T00:00:00.000Z`),
      session: where.session,
      ...sessionTimes(period, where.session),
      rooms,
      secondChance: sc === null ? null : { session: sc, label: LABELS.SecondChance, ...sessionTimes(period, sc), rooms },
      flags: { clash: false, overloadDay: false },
    });
  }

  const perSlot = new Map();
  const examsPerDay = new Map();
  for (const r of rows) {
    const key = slotKey(r.date, r.session);
    perSlot.set(key, (perSlot.get(key) || 0) + 1);
    if (r.type === "Exam") examsPerDay.set(r.date, (examsPerDay.get(r.date) || 0) + 1);
  }
  const limit = period.maxExamsPerDay || 2;
  for (const r of rows) {
    r.flags.clash = perSlot.get(slotKey(r.date, r.session)) > 1;
    r.flags.overloadDay = r.type === "Exam" && examsPerDay.get(r.date) > limit;
  }
  const code = (r) => String(r.course?.courseCode || "");
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.session - b.session || code(a).localeCompare(code(b), "en", { numeric: true }));
}

// The term (?academicTerm=, else the current term) and its Published period of `kind` (else its Final if published,
// else its Midterm). 400 bad ids or kind · 404 term not found · notPublished (404) no Published period.
async function publishedPeriod({ academicTerm, kind } = {}, notPublished = 404) {
  const problems = [];
  if (academicTerm !== undefined && academicTerm !== "" && !mongoose.isValidObjectId(academicTerm)) problems.push("academicTerm is not a valid id.");
  if (kind !== undefined && kind !== "" && !KINDS.includes(kind)) problems.push(`kind must be one of ${KINDS.join(", ")}.`);
  if (problems.length) throw httpError(400, problems.join(" "));

  const term = academicTerm ? await AcademicTerm.findById(academicTerm).select("year season").lean() : await getCurrentTerm();
  if (!term) throw httpError(academicTerm ? 404 : notPublished, academicTerm ? "Academic term not found" : NOT_PUBLISHED);
  const periods = await ExamPeriod.find({ academicTerm: term._id, status: "Published", ...(kind ? { kind } : {}) }).select("kind").lean();
  const period = periods.find((p) => p.kind === "Final") || periods[0];
  if (!period) throw httpError(notPublished, NOT_PUBLISHED);
  return period._id;
}

// GET /examSchedules/mine. student: { _id, fullName, studentId }. options.notPublished: the status when nothing is
// published (404 here, 409 for the calendar sync).
// { student, academicTerm, period: { _id, kind, startDate, endDate, publishedAt, revision }, exams: rows, summary }
async function forStudent(student, query = {}, { notPublished = 404 } = {}) {
  const periodId = await publishedPeriod(query, notPublished);
  const ctx = await loadPeriodContext(periodId);
  if (!ctx || ctx.period.status !== "Published") throw httpError(notPublished, NOT_PUBLISHED);
  const exams = studentSittings(ctx, student._id);
  const { period, term } = ctx;
  return {
    student: { _id: student._id, fullName: student.fullName ?? null, studentId: student.studentId ?? null },
    academicTerm: { _id: term._id, season: term.season, year: term.year, label: `${term.season} ${term.year}` },
    period: { _id: period._id, kind: period.kind, startDate: dayKey(period.startDate), endDate: dayKey(period.endDate), publishedAt: period.publishedAt ?? null, revision: period.revision ?? 0 },
    exams,
    summary: {
      exams: exams.filter((r) => r.type === "Exam").length,
      secondChance: exams.filter((r) => r.secondChance).length, // finals that have a second-chance midterm
      clashes: exams.filter((r) => r.flags.clash).length,
      overloadDays: new Set(exams.filter((r) => r.flags.overloadDay).map((r) => r.date)).size,
    },
  };
}

module.exports = { studentSittings, forStudent, LABELS, NOT_PUBLISHED };
