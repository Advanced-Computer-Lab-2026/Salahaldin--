/**
 * services/ExamTimetableService.js
 *
 * An exam period's timetable (exam timetabling, req TBD (exams)): loads everything one period needs in a few queries,
 * then shapes the timetable grid and the clash report from it. Who clashes is decided by ExamConflictService; this
 * file only reads the database and lays the answer out the way the printed schedules and the clash report screen
 * want it.
 *
 * Rosters are live (EnrolmentService), so the grid and the report follow advising edits without a regenerate.
 * studentCount stored on an exam is the roster size at the last generate or move; the report flags when it differs.
 *
 * generate() (step 4) places every exam (ExamPlacementService), gives each session's exams their rooms
 * (ExamRoomService), pairs and seats the second-chance sittings (ExamSecondChanceService, step 5) and saves the result. planGeneration() is the same work without saving, so it can be checked
 * on real rosters without writing.
 *
 * Deliverable: loadPeriodContext(periodId), evaluateContext(ctx), buildTimetable(ctx, evaluation, filter),
 * buildClashReport(ctx, evaluation, type), planGeneration(ctx, options), generate(periodId, options), REPORT_TYPES.
 */

const ExamPeriod = require("../models/ExamPeriod");
const Exam = require("../models/Exam");
const Room = require("../models/Room");
const User = require("../models/User");
const CourseOffering = require("../models/CourseOffering");
const { rosterByOffering } = require("./EnrolmentService");
const { examDays, dayKey, weekdayOf, groupLabel, syncExams, UNPLACED } = require("./ExamPeriodService");
const { evaluate, placement, slotKey } = require("./ExamConflictService");
const { placeExams } = require("./ExamPlacementService");
const { assignRooms } = require("./ExamRoomService");
const { planSecondChance } = require("./ExamSecondChanceService");

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const REPORT_TYPES = ["clash", "overload", "backToBack", "secondChanceLoad", "unplaced", "seats"];
const LIST_OF_TYPE = { clash: "clashes", overload: "overloads", backToBack: "backToBack", secondChanceLoad: "secondChanceLoad", unplaced: "unplaced", seats: "seatShortfalls" };
const NO_ISSUES = { clashes: 0, overloads: 0, backToBack: 0 };

// The period (with its term), its exams (course, groups, rooms), the live rosters and the active rooms.
// null when the period does not exist.
async function loadPeriodContext(periodId) {
  const period = await ExamPeriod.findById(periodId).populate("academicTerm", "year season").lean();
  if (!period) return null;
  const exams = await Exam.find({ examPeriod: period._id })
    .populate("course", "courseCode courseName")
    .populate("offering", "eligibleGroups")
    .populate("rooms.room", "code building")
    .populate("secondChance.rooms.room", "code building")
    .lean();
  const offeringIds = exams.map((exam) => exam.offering?._id).filter(Boolean);
  const [rosters, rooms, publishedOfferings] = await Promise.all([
    offeringIds.length > 0 ? rosterByOffering(period.academicTerm._id, offeringIds) : new Map(),
    Room.find({ isActive: { $ne: false } }).select("code building capacity").lean(),
    CourseOffering.countDocuments({ academicTerm: period.academicTerm._id, publicationStatus: "Published" }),
  ]);
  return { period, term: period.academicTerm, exams, rosters, rooms, publishedOfferings, seatsAvailable: rooms.reduce((n, room) => n + room.capacity, 0) };
}

const evaluateContext = (ctx) => evaluate({ period: ctx.period, exams: ctx.exams, rosters: ctx.rosters, seatsAvailable: ctx.seatsAvailable });

const courseOf = (exam) => (exam.course ? { _id: exam.course._id, courseCode: exam.course.courseCode, courseName: exam.course.courseName } : null);
const groupsOf = (exam) => (exam.offering?.eligibleGroups || []).map(({ major, semester }) => ({ major, semester, label: groupLabel({ major, semester }) }));
const roomsOf = (list) => (list || []).map(({ room, seats }) => ({ room: room?._id ? { _id: room._id, code: room.code, building: room.building } : room, seats }));
const byCourseCode = (a, b) => String(a.course?.courseCode || "").localeCompare(String(b.course?.courseCode || ""), "en", { numeric: true, sensitivity: "base" });

// A major/semester filter keeps an item when one of its groups matches every part given.
const matches = (groups, { major, semester } = {}) =>
  (!major && !semester) || groups.some((g) => (!major || g.major === major) && (!semester || g.semester === semester));

function periodSummary({ period, term, publishedOfferings = 0 }) {
  return {
    _id: period._id,
    kind: period.kind,
    status: period.status,
    revision: period.revision ?? 0,
    startDate: dayKey(period.startDate),
    endDate: dayKey(period.endDate),
    maxExamsPerDay: period.maxExamsPerDay,
    academicTerm: { _id: term._id, season: term.season, year: term.year, label: `${term.season} ${term.year}` },
    sessions: period.sessions.map(({ label, kind, startTime, endTime }) => ({ label, kind, startTime, endTime })),
    // The term's published course offerings: a period gets one exam per offering, so with none there is nothing to generate.
    publishedOfferings,
  };
}

// GET /examPeriods/:id/timetable: one block per calendar day (Fridays left out, holidays as labelled empty days), every
// session of the day (empty ones too) with its seat line and items; Unplaced and NoExam exams listed apart.
// With a major/semester filter only matching items are listed; seat totals stay for the whole session.
function buildTimetable(ctx, evaluation, filter = {}) {
  const { period, exams, seatsAvailable } = ctx;
  const validDays = new Set(examDays(period).map(dayKey));
  const items = new Map(); // slotKey -> items

  for (const exam of exams) {
    const where = placement(exam, period, validDays);
    if (!where) continue;
    const examId = String(exam._id);
    const base = { examId, course: courseOf(exam), groups: groupsOf(exam) };
    const put = (session, item) => {
      const key = slotKey(where.date, session);
      if (!items.has(key)) items.set(key, []);
      items.get(key).push(item);
    };
    put(where.session, {
      type: "Exam",
      ...base,
      studentCount: evaluation.studentCounts.get(examId) ?? 0,
      pinned: Boolean(exam.pinned),
      rooms: roomsOf(exam.rooms),
      issues: evaluation.examIssues.get(examId) || NO_ISSUES,
    });
    if (where.secondChanceSession !== null) {
      put(where.secondChanceSession, { type: "SecondChance", ...base, studentCount: exam.secondChance.students.length, rooms: roomsOf(exam.secondChance.rooms) });
    }
  }

  const holidays = new Map((period.excludedDates || []).map((h) => [dayKey(h.date), h.label]));
  const days = examDays({ ...period, excludedDates: [] }).map((day) => {
    const date = dayKey(day);
    if (holidays.has(date)) return { date, weekday: weekdayOf(day), holiday: holidays.get(date), sessions: [] };
    return {
      date,
      weekday: weekdayOf(day),
      holiday: null,
      sessions: period.sessions.map((s, i) => {
        const key = slotKey(date, i);
        return {
          session: i,
          kind: s.kind,
          seatsUsed: evaluation.seatsUsed.get(key) || 0,
          seatsAvailable,
          items: (items.get(key) || []).filter((item) => matches(item.groups, filter)).sort(byCourseCode),
        };
      }),
    };
  });

  const examById = new Map(exams.map((exam) => [String(exam._id), exam]));
  const unplaced = evaluation.unplaced
    .map(({ examId, unplacedReason }) => {
      const exam = examById.get(examId);
      return { _id: exam._id, course: courseOf(exam), groups: groupsOf(exam), studentCount: evaluation.studentCounts.get(examId) ?? 0, unplacedReason };
    })
    .filter((item) => matches(item.groups, filter))
    .sort(byCourseCode);
  const noExam = exams
    .filter((exam) => exam.status === "NoExam")
    .map((exam) => ({ _id: exam._id, course: courseOf(exam), groups: groupsOf(exam) }))
    .filter((item) => matches(item.groups, filter))
    .sort(byCourseCode);

  return { period: periodSummary(ctx), summary: evaluation.summary, days, unplaced, noExam };
}

// GET /examPeriods/:id/clashes: the summary always; every list, or only the one ?type= asks for. Students are named
// (fullName, studentId), looked up only for the students the lists mention.
async function buildClashReport(ctx, evaluation, type) {
  const wanted = type ? [LIST_OF_TYPE[type]] : Object.values(LIST_OF_TYPE);
  const studentLists = ["clashes", "overloads", "backToBack", "secondChanceLoad"].filter((list) => wanted.includes(list));
  const ids = [...new Set(studentLists.flatMap((list) => evaluation[list].map((row) => row.student)))];
  const users = new Map((ids.length ? await User.find({ _id: { $in: ids } }).select("fullName studentId").lean() : []).map((u) => [String(u._id), u]));
  const who = (id) => ({ _id: id, fullName: users.get(id)?.fullName ?? null, studentId: users.get(id)?.studentId ?? null });

  const courseCodes = new Map(ctx.exams.map((exam) => [String(exam._id), exam.course?.courseCode ?? null]));
  const ref = ({ _id, type: sittingType }) => ({ _id, courseCode: courseCodes.get(_id), type: sittingType });
  const byPlaceThenName = (a, b) =>
    a.date.localeCompare(b.date) || (a.session ?? 0) - (b.session ?? 0) || String(a.student.fullName || "").localeCompare(String(b.student.fullName || ""));

  const lists = {
    clashes: () => evaluation.clashes.map((row) => ({ student: who(row.student), date: row.date, session: row.session, exams: row.exams.map(ref) })).sort(byPlaceThenName),
    overloads: () => evaluation.overloads.map((row) => ({ student: who(row.student), date: row.date, exams: row.exams.map(ref) })).sort(byPlaceThenName),
    backToBack: () => evaluation.backToBack.map((row) => ({ student: who(row.student), date: row.date, exams: row.exams.map(ref) })).sort(byPlaceThenName),
    secondChanceLoad: () => evaluation.secondChanceLoad.map((row) => ({ student: who(row.student), date: row.date, sittings: row.sittings.map(ref) })).sort(byPlaceThenName),
    unplaced: () =>
      evaluation.unplaced
        .map(({ examId, unplacedReason }) => ({ _id: examId, courseCode: courseCodes.get(examId), unplacedReason }))
        .sort((a, b) => String(a.courseCode || "").localeCompare(String(b.courseCode || ""), "en", { numeric: true })),
    seatShortfalls: () => evaluation.seatShortfalls,
  };

  const rostersChangedSinceGeneration = ctx.exams.some(
    (exam) => exam.status === "Scheduled" && Number.isInteger(exam.studentCount) && exam.studentCount !== (evaluation.studentCounts.get(String(exam._id)) ?? 0)
  );
  return {
    summary: { ...evaluation.summary, rostersChangedSinceGeneration },
    ...Object.fromEntries(wanted.map((list) => [list, lists[list]()])),
  };
}

const toDate = (key) => new Date(`${key}T00:00:00.000Z`);

// Places the period's exams and gives each session's exams their rooms, without saving.
// Returns { placements, rooms: Map examId -> [{ room, seats }], roomShortfalls, exams (as they would be saved),
// evaluation (ExamConflictService.evaluate of the result) }.
function planGeneration(ctx, { keepPinned = true } = {}) {
  const { placements } = placeExams({ period: ctx.period, exams: ctx.exams, rosters: ctx.rosters, seatsAvailable: ctx.seatsAvailable, keepPinned });
  const studentCount = (exam) => ctx.rosters.get(String(exam.offering?._id ?? exam.offering))?.size || 0;
  const examById = new Map(ctx.exams.map((exam) => [String(exam._id), exam]));

  const bySlot = new Map();
  for (const p of placements) {
    if (p.status !== "Scheduled") continue;
    const key = slotKey(p.date, p.session);
    if (!bySlot.has(key)) bySlot.set(key, []);
    bySlot.get(key).push({ id: p.examId, seats: studentCount(examById.get(p.examId)) });
  }
  const rooms = new Map();
  const roomShortfalls = [];
  for (const [key, items] of bySlot) {
    const { assignments, shortfalls } = assignRooms(items, ctx.rooms);
    for (const [id, given] of assignments) rooms.set(id, given);
    const [date, session] = key.split("|");
    for (const shortfall of shortfalls) roomShortfalls.push({ examId: shortfall.id, date, session: Number(session), missing: shortfall.missing });
  }

  const placementById = new Map(placements.map((p) => [p.examId, p]));
  const placed = ctx.exams.map((exam) => {
    const p = placementById.get(String(exam._id));
    if (!p) return exam; // NoExam
    if (p.status === "Scheduled") {
      return { ...exam, status: "Scheduled", date: toDate(p.date), session: p.session, pinned: p.pinned, unplacedReason: null, rooms: rooms.get(p.examId) || [], studentCount: studentCount(exam) };
    }
    return { ...exam, status: "Unplaced", date: null, session: null, pinned: false, unplacedReason: p.unplacedReason, rooms: [], studentCount: studentCount(exam) };
  });

  // Each final's second-chance sitting: the paired SecondChance session on the final's day, with its own rooms.
  const secondChance = planSecondChance(ctx.period, placed, ctx.rooms);
  for (const s of secondChance.shortfalls) roomShortfalls.push(s);
  const exams = placed.map((exam) => {
    const sc = exam.secondChance || {};
    const a = secondChance.assignments.get(String(exam._id)) || { session: null, rooms: [] };
    return exam.status === "NoExam" ? exam : { ...exam, secondChance: { ...sc, students: sc.students || [], session: a.session, rooms: a.rooms } };
  });
  const evaluation = evaluate({ period: ctx.period, exams, rosters: ctx.rosters, seatsAvailable: ctx.seatsAvailable });
  return { placements, rooms, roomShortfalls, exams, evaluation };
}

// POST /examPeriods/:id/generate. Brings the exams in step with the term's published offerings (adds missing ones,
// deletes those whose offering is no longer published), places them, assigns rooms, saves every exam and marks the
// period Generated. A Published period needs confirm: true and goes back to Generated (publish again to show it).
// Returns null when the period does not exist, else { stats }.
async function generate(periodId, { keepPinned = true, confirm = false } = {}) {
  const found = await ExamPeriod.findById(periodId).select("status academicTerm").populate("academicTerm", "season year").lean();
  if (!found) return null;
  const term = found.academicTerm;
  const period = { ...found, academicTerm: term._id };
  if ((await CourseOffering.countDocuments({ academicTerm: term._id, publicationStatus: "Published" })) === 0) {
    throw httpError(409, `${term.season} ${term.year} has no published course offerings, so there are no exams to generate. Publish the term's offerings first.`);
  }
  if (period.status === "Published" && !confirm) {
    throw httpError(409, "This period is published, so students already see its timetable. Send confirm: true to generate it again; it then needs publishing again.");
  }

  const added = await syncExams(period);
  const published = await CourseOffering.find({ academicTerm: period.academicTerm, publicationStatus: "Published" }).distinct("_id");
  const { deletedCount: removed } = await Exam.deleteMany({ examPeriod: period._id, offering: { $nin: published } });

  const ctx = await loadPeriodContext(period._id);
  const plan = planGeneration(ctx, { keepPinned });

  const placementById = new Map(plan.placements.map((p) => [p.examId, p]));
  const writes = plan.exams
    .filter((exam) => placementById.has(String(exam._id)))
    .map((exam) => {
      const set =
        exam.status === "Scheduled"
          ? { status: "Scheduled", date: exam.date, session: exam.session, pinned: exam.pinned, unplacedReason: null, rooms: exam.rooms, "secondChance.session": exam.secondChance.session, "secondChance.rooms": exam.secondChance.rooms }
          : UNPLACED(exam.unplacedReason);
      return { updateOne: { filter: { _id: exam._id }, update: { $set: { ...set, studentCount: exam.studentCount } } } };
    });
  if (writes.length > 0) await Exam.bulkWrite(writes, { ordered: false });

  const { summary } = plan.evaluation;
  const placed = plan.placements.filter((p) => p.status === "Scheduled").length;
  const generationStats = { placed, unplaced: plan.placements.length - placed, clashes: summary.clashes, overloads: summary.overloads, backToBack: summary.backToBack };
  await ExamPeriod.updateOne({ _id: period._id }, { $set: { status: "Generated", generatedAt: new Date(), generationStats } });

  return {
    stats: {
      ...generationStats,
      noExam: ctx.exams.filter((exam) => exam.status === "NoExam").length,
      pinnedKept: plan.placements.filter((p) => p.pinned).length,
      seatShortfalls: summary.seatShortfalls + plan.roomShortfalls.length,
      examsAdded: added,
      examsRemoved: removed,
    },
  };
}

module.exports = { loadPeriodContext, evaluateContext, buildTimetable, buildClashReport, planGeneration, generate, REPORT_TYPES };
