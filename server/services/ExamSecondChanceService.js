/**
 * services/ExamSecondChanceService.js
 *
 * Second-chance midterms (exam timetabling, req TBD (exams)). A student who missed a course's midterm sits it during
 * the Final period of a Winter or Spring term, on the same day as that course's final, in the SecondChance session
 * paired with the final's session. The system has no attendance data, so a Coordinator or Administrator puts students
 * on an exam's list; the student must be enrolled in that offering this term.
 *
 * Pairing: the SecondChance session closest in time to the final's session (the gap between them), the earlier one
 * on a tie. With the default Final sessions, an 11:00 final pairs with 08:30 and a 14:30 final with 18:00.
 * Second-chance sittings get rooms like exams (ExamRoomService), per date + SecondChance session.
 * In a Published period a list change adds 1 to the revision and the student is told (step 7).
 *
 * Deliverable: pairSession (from ExamPeriodService), planSecondChance (pure), repairSecondChance(periodId), secondChanceView(periodId,
 * examId), addStudent(...), removeStudent(...).
 */

const mongoose = require("mongoose");
const ExamPeriod = require("../models/ExamPeriod");
const Exam = require("../models/Exam");
const Room = require("../models/Room");
const User = require("../models/User");
const { rosterByOffering } = require("./EnrolmentService");
const { hasSecondChance, dayKey, weekdayOf, pairSession, sittingLabel, bumpPublishedRevision } = require("./ExamPeriodService");
const { notifySecondChanceAdded, notifySecondChanceRemoved } = require("./NotificationService");
const { assignRooms } = require("./ExamRoomService");

const MAX_REASON = 200;
const STUDENT_ROLES = ["NormalStudent", "AdvisingStudent"];

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// Pairs every Scheduled exam that has second-chance students and gives each SecondChance session's sittings their
// rooms. Pure. exams: [{ _id, status, date, session, secondChance: { students } }]; rooms: the active rooms.
// Returns { assignments: Map examId -> { session, rooms: [{ room, seats }] }, shortfalls: [{ examId, date, session,
// missing }] } with an entry for every exam that has students (session null while its final is not placed).
function planSecondChance(period, exams, rooms) {
  const assignments = new Map();
  const bySlot = new Map();
  for (const exam of exams) {
    const students = exam.secondChance?.students || [];
    if (students.length === 0) continue;
    const id = String(exam._id);
    const session = exam.status === "Scheduled" && exam.date && Number.isInteger(exam.session) ? pairSession(period.sessions, exam.session) : null;
    assignments.set(id, { session, rooms: [] });
    if (session === null) continue;
    const key = `${dayKey(exam.date)}|${session}`;
    if (!bySlot.has(key)) bySlot.set(key, []);
    bySlot.get(key).push({ id, seats: students.length });
  }
  const shortfalls = [];
  for (const [key, items] of bySlot) {
    const result = assignRooms(items, rooms);
    for (const [id, given] of result.assignments) assignments.get(id).rooms = given;
    const [date, session] = key.split("|");
    for (const s of result.shortfalls) shortfalls.push({ examId: s.id, date, session: Number(session), missing: s.missing });
  }
  return { assignments, shortfalls };
}

// Re-pairs and re-seats every second-chance sitting of a period, and clears the pairing of exams with no students
// left. Run after a list changes and after a period's sessions or dates change. Returns the room shortfalls.
async function repairSecondChance(periodId) {
  const period = await ExamPeriod.findById(periodId).select("sessions").lean();
  if (!period) return [];
  const [exams, rooms] = await Promise.all([
    Exam.find({ examPeriod: periodId, $or: [{ "secondChance.students.0": { $exists: true } }, { "secondChance.session": { $ne: null } }] })
      .select("status date session secondChance")
      .lean(),
    Room.find({ isActive: { $ne: false } }).select("code building capacity").lean(),
  ]);
  const { assignments, shortfalls } = planSecondChance(period, exams, rooms);
  const writes = exams.map((exam) => {
    const a = assignments.get(String(exam._id)) || { session: null, rooms: [] };
    return { updateOne: { filter: { _id: exam._id }, update: { $set: { "secondChance.session": a.session, "secondChance.rooms": a.rooms } } } };
  });
  if (writes.length > 0) await Exam.bulkWrite(writes, { ordered: false });
  return shortfalls;
}

async function loadPeriodAndExam(periodId, examId) {
  if (!mongoose.isValidObjectId(periodId)) throw httpError(400, "Invalid exam period id");
  if (!mongoose.isValidObjectId(examId)) throw httpError(400, "Invalid exam id");
  const period = await ExamPeriod.findById(periodId).populate("academicTerm", "year season").select("kind sessions academicTerm status").lean();
  if (!period) throw httpError(404, "Exam period not found");
  const exam = await Exam.findOne({ _id: examId, examPeriod: period._id }).populate("course", "courseCode courseName").lean();
  if (!exam) throw httpError(404, "Exam not found in this period");
  return { period, exam };
}

function requireSecondChancePeriod(period) {
  if (!hasSecondChance(period.academicTerm?.season, period.kind)) {
    throw httpError(400, "Second-chance midterms belong to the Final period of a Winter or Spring term only.");
  }
}

// GET .../exams/:examId/secondChance: the sitting and its students.
// { examId, course, finalSession, date, weekday, session, label, startTime, endTime, rooms, students: [{ _id,
//   fullName, studentId, reason, addedAt, addedBy }] }   date/session/times are null while the final is not placed.
async function secondChanceView(periodId, examId) {
  const { period, exam } = await loadPeriodAndExam(periodId, examId);
  const fresh = await Exam.findById(exam._id).populate("course", "courseCode courseName").populate("secondChance.rooms.room", "code building").lean();
  const sc = fresh.secondChance || {};
  const entries = sc.students || [];
  const users = new Map(
    (entries.length ? await User.find({ _id: { $in: entries.flatMap((e) => [e.student, e.addedBy].filter(Boolean)) } }).select("fullName studentId").lean() : []).map((u) => [String(u._id), u])
  );
  const session = Number.isInteger(sc.session) ? period.sessions[sc.session] : null;
  const placed = session && fresh.status === "Scheduled" && fresh.date;
  return {
    examId: fresh._id,
    course: fresh.course ? { _id: fresh.course._id, courseCode: fresh.course.courseCode, courseName: fresh.course.courseName } : null,
    finalStatus: fresh.status,
    date: placed ? dayKey(fresh.date) : null,
    weekday: placed ? weekdayOf(fresh.date) : null,
    session: placed ? sc.session : null,
    label: placed ? session.label : null,
    startTime: placed ? session.startTime : null,
    endTime: placed ? session.endTime : null,
    rooms: (sc.rooms || []).map(({ room, seats }) => ({ room: room?._id ? { _id: room._id, code: room.code, building: room.building } : room, seats })),
    students: entries
      .map((e) => ({
        _id: e.student,
        fullName: users.get(String(e.student))?.fullName ?? null,
        studentId: users.get(String(e.student))?.studentId ?? null,
        reason: e.reason || null,
        addedAt: e.addedAt,
        addedBy: e.addedBy ? { _id: e.addedBy, fullName: users.get(String(e.addedBy))?.fullName ?? null } : null,
      }))
      .sort((a, b) => String(a.fullName || "").localeCompare(String(b.fullName || ""))),
  };
}

function readReason(reason) {
  if (reason === undefined || reason === null || reason === "") return null;
  if (typeof reason !== "string") throw httpError(400, "reason must be text");
  const text = reason.trim().replace(/\s+/g, " ");
  if (text.length > MAX_REASON) throw httpError(400, `reason must be at most ${MAX_REASON} characters`);
  return text || null;
}

// POST .../exams/:examId/secondChance { student, reason? }.
async function addStudent(periodId, examId, studentId, addedBy, reasonInput) {
  const reason = readReason(reasonInput);
  if (studentId === undefined || studentId === null || studentId === "") throw httpError(400, "student is required");
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, "student is not a valid id");
  const { period, exam } = await loadPeriodAndExam(periodId, examId);
  requireSecondChancePeriod(period);
  if (exam.status === "NoExam") throw httpError(400, `${exam.course?.courseCode || "This course"} has no exam in this period, so it has no second-chance midterm.`);

  const student = await User.findById(studentId).select("fullName role").lean();
  if (!student) throw httpError(404, "Student not found");
  if (!STUDENT_ROLES.includes(student.role)) throw httpError(400, `${student.fullName} is not a student.`);
  const roster = (await rosterByOffering(period.academicTerm._id, [exam.offering])).get(String(exam.offering));
  if (!roster || !roster.has(String(student._id))) {
    throw httpError(400, `${student.fullName} is not enrolled in ${exam.course?.courseCode || "this course"} this term.`);
  }

  const entry = { student: student._id, addedBy, addedAt: new Date(), ...(reason ? { reason } : {}) };
  const { modifiedCount } = await Exam.updateOne(
    { _id: exam._id, "secondChance.students.student": { $ne: student._id } },
    { $push: { "secondChance.students": entry } }
  );
  if (modifiedCount === 0) throw httpError(409, `${student.fullName} is already on the second-chance list for ${exam.course?.courseCode || "this course"}.`);
  await repairSecondChance(period._id);
  const view = await secondChanceView(periodId, examId);
  // In a Published timetable the student sees the sitting at once: 1 more revision, and they are told when it is.
  if (period.status === "Published") {
    await bumpPublishedRevision(period._id);
    const when = view.date ? sittingLabel(view.date, view.startTime) : null;
    await notifySecondChanceAdded(student._id, exam.course?.courseCode || "course", when, view.rooms.map((r) => r.room?.code).filter(Boolean));
  }
  return view;
}

// DELETE .../exams/:examId/secondChance/:studentId.
async function removeStudent(periodId, examId, studentId) {
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, "Invalid student id");
  const { period, exam } = await loadPeriodAndExam(periodId, examId);
  const { modifiedCount } = await Exam.updateOne({ _id: exam._id }, { $pull: { "secondChance.students": { student: new mongoose.Types.ObjectId(String(studentId)) } } });
  if (modifiedCount === 0) throw httpError(404, "That student is not on this exam's second-chance list.");
  await repairSecondChance(period._id);
  if (period.status === "Published") {
    await bumpPublishedRevision(period._id);
    await notifySecondChanceRemoved(studentId, exam.course?.courseCode || "course");
  }
  return secondChanceView(periodId, examId);
}

module.exports = { pairSession, planSecondChance, repairSecondChance, secondChanceView, addStudent, removeStudent, requireSecondChancePeriod };
