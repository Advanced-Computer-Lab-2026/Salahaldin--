/**
 * services/ExamMoveService.js
 *
 * A Coordinator moves one exam (exam timetabling, req TBD (exams)), seeing first what the move would do: every option
 * in the period with its impact (the live grid), one option in detail with the students it hurts, then the move
 * itself. The exam's second-chance sitting follows it to the session paired with the new one.
 *
 * A move that creates new clashes or overloads, or doesn't fit the seats, needs confirm: true (decision D2: allowed
 * with confirmation, logged). The move is only applied if the exam is still where it was when the impact was worked
 * out, so a stale preview is never applied. A moved exam is pinned (a regenerate keeps it there), the rooms of its old
 * and new session are assigned again, the second-chance sittings are paired again, and an ExamChangeLog is written.
 * In a Published period the move adds 1 to the revision and that exam's students are told (step 7).
 *
 * Deliverable: moveOptions, previewMove, moveExam, history.
 */

const mongoose = require("mongoose");
const Exam = require("../models/Exam");
const ExamChangeLog = require("../models/ExamChangeLog");
const User = require("../models/User");
const { dayKey, weekdayOf, examDays, pairSession, sittingLabel, bumpPublishedRevision } = require("./ExamPeriodService");
const { impactOfMove, slotOptions, slotKey } = require("./ExamConflictService");
const { loadPeriodContext } = require("./ExamTimetableService");
const { assignRooms } = require("./ExamRoomService");
const { repairSecondChance } = require("./ExamSecondChanceService");
const { notifyExamMoved, notifySecondChanceMoved } = require("./NotificationService");

const MAX_REASON = 200;
const AFFECTED_CAP = 100;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The period's context and the exam in it. 400 bad ids or a NoExam exam, 404 not found.
async function load(periodId, examId) {
  if (!mongoose.isValidObjectId(periodId)) throw httpError(400, "Invalid exam period id");
  if (!mongoose.isValidObjectId(examId)) throw httpError(400, "Invalid exam id");
  const ctx = await loadPeriodContext(periodId);
  if (!ctx) throw httpError(404, "Exam period not found");
  const exam = ctx.exams.find((e) => String(e._id) === String(examId));
  if (!exam) throw httpError(404, "Exam not found in this period");
  if (exam.status === "NoExam") throw httpError(400, `${exam.course?.courseCode || "This course"} has no exam in this period. Set it back to Unplaced first.`);
  return { ctx, exam };
}

// { date: "YYYY-MM-DD", session } -> checked against the period. One 400 listing every problem.
function readTarget(ctx, date, session) {
  const problems = [];
  if (typeof date !== "string" || !DATE.test(date) || Number.isNaN(new Date(`${date}T00:00:00.000Z`).getTime())) problems.push("date must be a day like 2027-01-16.");
  const index = typeof session === "string" && /^\d+$/.test(session.trim()) ? Number(session) : session;
  if (!Number.isInteger(index)) problems.push("session must be a session number (0 is the first session of the day).");
  if (problems.length) throw httpError(400, problems.join(" "));
  const s = ctx.period.sessions[index];
  if (!s) problems.push(`Session ${index} does not exist; this period has ${ctx.period.sessions.length} sessions a day (0 to ${ctx.period.sessions.length - 1}).`);
  else if (s.kind !== "Exam") problems.push(`Session ${index} (${s.startTime}) is a second-chance session; exams move to Exam sessions only.`);
  if (!examDays(ctx.period).some((day) => dayKey(day) === date)) problems.push(`${date} is not an exam day of this period (outside it, a Friday or a holiday).`);
  if (problems.length) throw httpError(400, problems.join(" "));
  return { date, session: index };
}

const examSummary = (ctx, exam, studentCount, secondChanceCount) => {
  const s = Number.isInteger(exam.session) ? ctx.period.sessions[exam.session] : null;
  return {
    _id: exam._id,
    courseCode: exam.course?.courseCode ?? null,
    courseName: exam.course?.courseName ?? null,
    status: exam.status,
    date: exam.status === "Scheduled" && exam.date ? dayKey(exam.date) : null,
    session: exam.status === "Scheduled" ? exam.session : null,
    startTime: exam.status === "Scheduled" ? s?.startTime ?? null : null,
    pinned: Boolean(exam.pinned),
    studentCount,
    secondChanceCount,
  };
};

// GET .../exams/:examId/options: every exam day x Exam session with its impact.
async function moveOptions(periodId, examId) {
  const { ctx, exam } = await load(periodId, examId);
  const result = slotOptions(ctx, exam._id);
  return { exam: examSummary(ctx, exam, result.studentCount, result.secondChanceCount), options: result.options };
}

// GET .../exams/:examId/preview?date=&session=: one option, with the students it hurts (named, at most 100).
async function previewMove(periodId, examId, date, session) {
  const { ctx, exam } = await load(periodId, examId);
  const target = readTarget(ctx, date, session);
  const impact = impactOfMove(ctx, exam._id, target, { withStudents: true });
  const hardFirst = (row) => (row.issues.includes("clash") || row.issues.includes("overload") ? 0 : 1);
  const shown = impact.affected.slice().sort((a, b) => hardFirst(a) - hardFirst(b)).slice(0, AFFECTED_CAP);
  const users = new Map((shown.length ? await User.find({ _id: { $in: shown.map((row) => row.student) } }).select("fullName studentId").lean() : []).map((u) => [String(u._id), u]));
  const affectedStudents = shown
    .map((row) => ({ _id: row.student, fullName: users.get(row.student)?.fullName ?? null, studentId: users.get(row.student)?.studentId ?? null, issues: row.issues }))
    .sort((a, b) => hardFirst(a) - hardFirst(b) || String(a.fullName || "").localeCompare(String(b.fullName || "")));
  const { affected, ...option } = impact;
  return { exam: examSummary(ctx, exam, ctx.rosters.get(String(exam.offering?._id ?? exam.offering))?.size || 0, exam.secondChance?.students?.length || 0), option, affectedStudents, affectedCount: affected.length };
}

// Gives every exam in these date+session slots its rooms again, and refreshes their student counts.
async function reseat(periodId, keys) {
  const ctx = await loadPeriodContext(periodId);
  const size = (exam) => ctx.rosters.get(String(exam.offering?._id ?? exam.offering))?.size || 0;
  const writes = [];
  for (const key of keys) {
    const inSlot = ctx.exams.filter((e) => e.status === "Scheduled" && e.date && slotKey(dayKey(e.date), e.session) === key);
    const { assignments } = assignRooms(inSlot.map((e) => ({ id: String(e._id), seats: size(e) })), ctx.rooms);
    for (const exam of inSlot) {
      writes.push({ updateOne: { filter: { _id: exam._id }, update: { $set: { rooms: assignments.get(String(exam._id)) || [], studentCount: size(exam) } } } });
    }
  }
  if (writes.length) await Exam.bulkWrite(writes, { ordered: false });
}

function readReason(reason) {
  if (typeof reason !== "string" || !reason.trim()) throw httpError(400, "reason is required: say why the exam moves.");
  const text = reason.trim().replace(/\s+/g, " ");
  if (text.length > MAX_REASON) throw httpError(400, `reason must be at most ${MAX_REASON} characters`);
  return text;
}

// A move in a Published period: 1 more revision, and the exam's students are told where it went. Students on its
// second-chance list are told where their sitting went instead.
async function tellStudents(ctx, exam, roster, from, target) {
  await bumpPublishedRevision(ctx.period._id);
  const sessions = ctx.period.sessions;
  const courseCode = exam.course?.courseCode || "Your";
  const examLabel = `${ctx.period.kind.toLowerCase()} exam`;
  const secondChance = new Set((exam.secondChance?.students || []).map((entry) => String(entry.student)));
  const others = [...(roster || [])].map(String).filter((id) => !secondChance.has(id));
  const to = sittingLabel(target.date, sessions[target.session]?.startTime);
  await notifyExamMoved(others, { courseCode, examLabel, from: from ? sittingLabel(from.date, sessions[from.session]?.startTime) : null, to });
  if (secondChance.size > 0) {
    const sitting = pairSession(sessions, target.session);
    const when = sitting === null ? to : sittingLabel(target.date, sessions[sitting]?.startTime);
    await notifySecondChanceMoved([...secondChance], { courseCode, to: when });
  }
}

// PATCH .../exams/:examId { date, session, reason, confirm? }.
// Returns { moved: true, examId, impact } or, when it needs confirm, { moved: false, impact, message } (send 409).
async function moveExam(periodId, examId, { date, session, reason, confirm }, by) {
  const text = readReason(reason);
  const { ctx, exam } = await load(periodId, examId);
  const target = readTarget(ctx, date, session);
  const from = exam.status === "Scheduled" && exam.date ? { date: dayKey(exam.date), session: exam.session } : null;
  if (from && from.date === target.date && from.session === target.session) throw httpError(400, "The exam already sits in that session.");

  const { affected, ...impact } = impactOfMove(ctx, exam._id, target, { withStudents: true });
  const hard = impact.newClashes > 0 || impact.newOverloads > 0 || !impact.roomFit;
  if (hard && !confirm) {
    const parts = [];
    if (impact.newClashes) parts.push(`puts ${plural(impact.newClashes, "student", "students")} in a clash`);
    if (impact.newOverloads) parts.push(`puts ${plural(impact.newOverloads, "student", "students")} over the daily limit`);
    if (!impact.roomFit) parts.push("doesn't fit the seats of that session");
    return { moved: false, impact, message: `This move ${parts.join(", ")}. Send confirm: true to move anyway.` };
  }

  const roster = ctx.rosters.get(String(exam.offering?._id ?? exam.offering));
  const { matchedCount } = await Exam.updateOne(
    { _id: exam._id, status: exam.status, date: exam.date ?? null, session: exam.session ?? null },
    { $set: { status: "Scheduled", date: new Date(`${target.date}T00:00:00.000Z`), session: target.session, pinned: true, unplacedReason: null, studentCount: roster?.size || 0 } }
  );
  if (matchedCount === 0) throw httpError(409, "Someone else changed this exam just now. Reload and try again.");

  await reseat(ctx.period._id, [from && slotKey(from.date, from.session), slotKey(target.date, target.session)].filter(Boolean));
  await repairSecondChance(ctx.period._id);
  const moved = await Exam.findById(exam._id).select("rooms").lean();
  const roomsOf = (list) => (list || []).map(({ room, seats }) => ({ room: room?._id ?? room, seats }));
  await ExamChangeLog.create({
    exam: exam._id,
    examPeriod: ctx.period._id,
    by,
    from: from ? { date: new Date(`${from.date}T00:00:00.000Z`), session: from.session, rooms: roomsOf(exam.rooms) } : { date: null, session: null, rooms: [] },
    to: { date: new Date(`${target.date}T00:00:00.000Z`), session: target.session, rooms: roomsOf(moved.rooms) },
    impact: {
      clashes: impact.clashes, newClashes: impact.newClashes, resolvedClashes: impact.resolvedClashes, overloads: impact.overloads,
      newOverloads: impact.newOverloads, resolvedOverloads: impact.resolvedOverloads, newBackToBack: impact.newBackToBack,
      newSecondChanceLoad: impact.newSecondChanceLoad, roomFit: impact.roomFit,
    },
    confirmed: hard,
    reason: text,
  });
  if (ctx.period.status === "Published") await tellStudents(ctx, exam, roster, from, target);
  return { moved: true, examId: exam._id, impact };
}

// GET .../exams/:examId/history: the exam's moves, newest first.
async function history(periodId, examId) {
  if (!mongoose.isValidObjectId(periodId)) throw httpError(400, "Invalid exam period id");
  if (!mongoose.isValidObjectId(examId)) throw httpError(400, "Invalid exam id");
  const ctx = await loadPeriodContext(periodId);
  if (!ctx) throw httpError(404, "Exam period not found");
  if (!ctx.exams.some((e) => String(e._id) === String(examId))) throw httpError(404, "Exam not found in this period");
  const logs = await ExamChangeLog.find({ exam: examId })
    .sort({ createdAt: -1 })
    .populate("by", "fullName")
    .populate("from.rooms.room", "code")
    .populate("to.rooms.room", "code")
    .lean();
  const place = (p) => {
    if (!p?.date) return null;
    const s = ctx.period.sessions[p.session];
    return { date: dayKey(p.date), weekday: weekdayOf(p.date), session: p.session, startTime: s?.startTime ?? null, endTime: s?.endTime ?? null, rooms: (p.rooms || []).map((r) => r.room?.code ?? null) };
  };
  return logs.map((log) => ({
    _id: log._id,
    by: log.by ? { _id: log.by._id, fullName: log.by.fullName } : null,
    from: place(log.from),
    to: place(log.to),
    impact: log.impact,
    confirmed: Boolean(log.confirmed),
    reason: log.reason,
    createdAt: log.createdAt,
  }));
}

module.exports = { moveOptions, previewMove, moveExam, history };
