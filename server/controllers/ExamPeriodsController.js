/**
 * controllers/ExamPeriodsController.js
 *
 * Request handlers for the `examPeriods` resource: a term's Midterm and Final exam periods and their exams (exam
 * timetabling, req TBD (exams)). Each handler is wired to its method, path and role guard in
 * routes/ExamPeriodsRoutes.js, mounted at /api/examPeriods.
 *
 * Input is checked inline (readPeriodInput), and every problem is reported in one 400 so the Coordinator fixes everything
 * in one go. The season rules (no Summer midterm, second-chance sessions only in a Winter or Spring Final), default
 * sessions and exam days come from services/ExamPeriodService.js. Handlers throw on failure and never catch, except
 * to turn a duplicate-key error into a 409; ErrorHandlerMiddleware.js is the only place an error becomes an HTTP
 * response. Successful responses use the envelope { success: true, data, error: null }.
 *
 * Dates in responses are "YYYY-MM-DD" (the Cairo calendar day) and times "HH:mm".
 */

const mongoose = require("mongoose");
const AcademicTerm = require("../models/AcademicTerm");
const ExamPeriod = require("../models/ExamPeriod");
const Exam = require("../models/Exam");
const rules = require("../services/ExamPeriodService");
const timetable = require("../services/ExamTimetableService");
const secondChance = require("../services/ExamSecondChanceService");
const moves = require("../services/ExamMoveService");
const publishing = require("../services/ExamPublishService");
const PdfService = require("../services/PdfService");
const ExamChangeLog = require("../models/ExamChangeLog");

const KINDS = ["Midterm", "Final"];
const SESSION_KINDS = ["Exam", "SecondChance"];
const EXAM_STATUSES = ["Scheduled", "Unplaced", "NoExam"];
const EDITABLE_FIELDS = ["startDate", "endDate", "excludedDates", "sessions", "maxExamsPerDay"];
const MAX_PERIOD_DAYS = 60;
const MAX_HOLIDAYS = 30;
const MAX_HOLIDAY_LABEL = 60;
const MAX_SESSIONS = 6;
const MAX_SESSION_LABEL = 40;
const MAX_EXAMS_PER_DAY = 4;
const DEFAULT_MAX_EXAMS_PER_DAY = 2;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAJORS = ["CS", "DMET"];
const MAX_SEMESTER = 12;

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

const isMissing = (value) => value === undefined || value === null || value === "";
const has = (body, field) => Object.prototype.hasOwnProperty.call(body, field);
const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const collapseSpaces = (value) => value.trim().replace(/\s+/g, " ");
const termLabel = (term) => `${term.season} ${term.year}`;

// Accepts 2 or "2"; anything else (2.5, "", "abc", true) becomes NaN.
function toWholeNumber(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : NaN;
  if (typeof value === "string" && /^\s*\d+\s*$/.test(value)) return Number(value);
  return NaN;
}

// confirm: true lets a change through that would otherwise need a second look (a published period, unplaced exams).
function readConfirm(body) {
  if (body.confirm === undefined) return false;
  if (body.confirm === true || body.confirm === "true") return true;
  if (body.confirm === false || body.confirm === "false") return false;
  throw httpError(400, "confirm must be true or false");
}

function readId(id, what) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, `Invalid ${what} id`);
  return id;
}

// A calendar day: "2027-01-16" or any ISO 8601 date string. Returns midnight UTC of that day, or null (problem noted).
function readDay(value, name, problems) {
  if (isMissing(value)) {
    problems.push(`${name} is required.`);
    return null;
  }
  const date = typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    problems.push(`${name} must be a date like 2027-01-16.`);
    return null;
  }
  return rules.toExamDay(date);
}

function readHolidays(value, startDate, endDate, problems) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    problems.push("excludedDates must be a list of { date, label }.");
    return [];
  }
  if (value.length > MAX_HOLIDAYS) {
    problems.push(`A period can have at most ${MAX_HOLIDAYS} holidays.`);
    return [];
  }
  const seen = new Set();
  const holidays = [];
  value.forEach((entry, i) => {
    const where = `Holiday ${i + 1}`;
    if (!isPlainObject(entry)) {
      problems.push(`${where} must be { date, label }.`);
      return;
    }
    const date = readDay(entry.date, `${where} date`, problems);
    const label = typeof entry.label === "string" ? collapseSpaces(entry.label) : "";
    if (!label) problems.push(`${where} needs a label, like "Arafat Day".`);
    else if (label.length > MAX_HOLIDAY_LABEL) problems.push(`${where} label must be at most ${MAX_HOLIDAY_LABEL} characters.`);
    if (!date) return;
    const key = rules.dayKey(date);
    if (startDate && endDate && (date < startDate || date > endDate)) problems.push(`${where} (${key}) is outside the period.`);
    else if (rules.isFriday(date)) problems.push(`${where} (${key}) is a Friday, and Fridays are never exam days.`);
    else if (seen.has(key)) problems.push(`${where} (${key}) is listed twice.`);
    seen.add(key);
    holidays.push({ date, label });
  });
  return holidays.sort((a, b) => a.date - b.date);
}

function readSessions(value, season, kind, problems) {
  if (value === undefined || value === null) return rules.defaultSessions(season, kind);
  if (!Array.isArray(value) || value.length === 0) {
    problems.push("sessions must be a list of { label?, kind?, startTime, endTime } with at least one session.");
    return [];
  }
  if (value.length > MAX_SESSIONS) {
    problems.push(`A period can have at most ${MAX_SESSIONS} sessions a day.`);
    return [];
  }
  let wellFormed = true;
  const sessions = value.map((entry, i) => {
    const where = `Session ${i + 1}`;
    if (!isPlainObject(entry)) {
      problems.push(`${where} must be { label?, kind?, startTime, endTime }.`);
      wellFormed = false;
      return null;
    }
    const sessionKind = isMissing(entry.kind) ? "Exam" : entry.kind;
    if (!SESSION_KINDS.includes(sessionKind)) {
      problems.push(`${where} kind must be Exam or SecondChance.`);
      wellFormed = false;
    }
    for (const field of ["startTime", "endTime"]) {
      if (typeof entry[field] !== "string" || !TIME.test(entry[field])) {
        problems.push(`${where} ${field} must be HH:mm, like 08:30.`);
        wellFormed = false;
      }
    }
    let label = rules.defaultSessionLabel(kind, sessionKind);
    if (!isMissing(entry.label)) {
      if (typeof entry.label !== "string") problems.push(`${where} label must be text.`);
      else if (collapseSpaces(entry.label).length > MAX_SESSION_LABEL) problems.push(`${where} label must be at most ${MAX_SESSION_LABEL} characters.`);
      else label = collapseSpaces(entry.label) || label;
    }
    return { label, kind: sessionKind, startTime: entry.startTime, endTime: entry.endTime };
  });
  if (wellFormed) problems.push(...rules.sessionLayoutProblems(sessions, season, kind));
  return sessions;
}

// Checks the editable fields of a period of this term and kind. Sessions left out get the season's defaults. Collects
// every problem first and throws one 400.
function readPeriodInput(values, term, kind) {
  const problems = [];

  const startDate = readDay(values.startDate, "startDate", problems);
  const endDate = readDay(values.endDate, "endDate", problems);
  if (startDate && endDate) {
    if (startDate > endDate) problems.push("endDate must be on or after startDate.");
    else if ((endDate - startDate) / DAY_MS + 1 > MAX_PERIOD_DAYS) problems.push(`An exam period can be at most ${MAX_PERIOD_DAYS} days long.`);
    if ((term.termStart && startDate < term.termStart) || (term.termEnd && endDate > term.termEnd)) {
      problems.push(`The period must fall within the ${termLabel(term)} term (${rules.dayKey(term.termStart)} to ${rules.dayKey(term.termEnd)}).`);
    }
  }

  const excludedDates = readHolidays(values.excludedDates, startDate, endDate, problems);
  const sessions = readSessions(values.sessions, term.season, kind, problems);

  let maxExamsPerDay = DEFAULT_MAX_EXAMS_PER_DAY;
  if (!isMissing(values.maxExamsPerDay)) {
    maxExamsPerDay = toWholeNumber(values.maxExamsPerDay);
    if (!(maxExamsPerDay >= 1 && maxExamsPerDay <= MAX_EXAMS_PER_DAY)) {
      problems.push(`maxExamsPerDay must be a whole number from 1 to ${MAX_EXAMS_PER_DAY}.`);
    }
  }

  if (problems.length === 0 && rules.examDays({ startDate, endDate, excludedDates }).length === 0) {
    problems.push("The period has no exam days once Fridays and holidays are left out.");
  }
  if (problems.length > 0) throw httpError(400, problems.join(" "));
  return { startDate, endDate, excludedDates, sessions, maxExamsPerDay };
}

// A term's Midterm period comes before its Final period, without overlapping.
async function checkOrderWithOtherPeriod(termId, kind, { startDate, endDate }) {
  const other = await ExamPeriod.findOne({ academicTerm: termId, kind: kind === "Midterm" ? "Final" : "Midterm" }).select("startDate endDate").lean();
  if (!other) return;
  if (kind === "Midterm" && endDate >= other.startDate) {
    throw httpError(400, `The Midterm period must end before the Final period starts (${rules.dayKey(other.startDate)}).`);
  }
  if (kind === "Final" && startDate <= other.endDate) {
    throw httpError(400, `The Final period must start after the Midterm period ends (${rules.dayKey(other.endDate)}).`);
  }
}

// { periodId: { total, scheduled, unplaced, noExam } } for these periods.
async function examCountsFor(periodIds) {
  const rows = await Exam.aggregate([
    { $match: { examPeriod: { $in: periodIds.map((id) => new mongoose.Types.ObjectId(String(id))) } } },
    { $group: { _id: { period: "$examPeriod", status: "$status" }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(periodIds.map((id) => [String(id), { total: 0, scheduled: 0, unplaced: 0, noExam: 0 }]));
  const keys = { Scheduled: "scheduled", Unplaced: "unplaced", NoExam: "noExam" };
  for (const row of rows) {
    const entry = counts.get(String(row._id.period));
    if (!entry) continue;
    entry.total += row.count;
    if (keys[row._id.status]) entry[keys[row._id.status]] += row.count;
  }
  return counts;
}

function formatPeriod(period, examCounts) {
  const term = period.academicTerm;
  return {
    _id: period._id,
    academicTerm: term?._id ? { _id: term._id, year: term.year, season: term.season, label: termLabel(term) } : term,
    kind: period.kind,
    startDate: rules.dayKey(period.startDate),
    endDate: rules.dayKey(period.endDate),
    excludedDates: (period.excludedDates || []).map((holiday) => ({ date: rules.dayKey(holiday.date), weekday: rules.weekdayOf(holiday.date), label: holiday.label })),
    sessions: (period.sessions || []).map(({ label, kind, startTime, endTime }) => ({ label, kind, startTime, endTime })),
    maxExamsPerDay: period.maxExamsPerDay,
    hasSecondChance: term?.season ? rules.hasSecondChance(term.season, period.kind) : undefined,
    status: period.status,
    revision: period.revision ?? 0,
    generatedAt: period.generatedAt ?? null,
    publishedAt: period.publishedAt ?? null,
    generationStats: period.generationStats?.placed === undefined ? null : period.generationStats,
    examCounts: examCounts || { total: 0, scheduled: 0, unplaced: 0, noExam: 0 },
    createdAt: period.createdAt,
    updatedAt: period.updatedAt,
  };
}

// One period with its term, exam counts and exam days.
async function periodDetail(id) {
  const period = await ExamPeriod.findById(id).populate("academicTerm", "year season").lean();
  if (!period) throw httpError(404, "Exam period not found");
  const counts = await examCountsFor([period._id]);
  return {
    ...formatPeriod(period, counts.get(String(period._id))),
    examDays: rules.examDays(period).map((day) => ({ date: rules.dayKey(day), weekday: rules.weekdayOf(day) })),
  };
}

function formatExam(exam, period) {
  const session = Number.isInteger(exam.session) ? period.sessions[exam.session] : null;
  return {
    _id: exam._id,
    course: exam.course ? { _id: exam.course._id, courseCode: exam.course.courseCode, courseName: exam.course.courseName } : null,
    offering: exam.offering?._id ?? exam.offering,
    groups: (exam.offering?.eligibleGroups || []).map(({ major, semester }) => ({ major, semester, label: rules.groupLabel({ major, semester }) })),
    status: exam.status,
    date: exam.date ? rules.dayKey(exam.date) : null,
    weekday: exam.date ? rules.weekdayOf(exam.date) : null,
    session: Number.isInteger(exam.session) ? exam.session : null,
    startTime: session?.startTime ?? null,
    endTime: session?.endTime ?? null,
    rooms: (exam.rooms || []).map(({ room, seats }) => ({ room: room?._id ? { _id: room._id, code: room.code, building: room.building } : room, seats })),
    studentCount: exam.studentCount ?? null,
    unplacedReason: exam.unplacedReason ?? null,
    pinned: Boolean(exam.pinned),
    secondChanceCount: exam.secondChance?.students?.length || 0,
  };
}

const findExams = (filter) =>
  Exam.find(filter)
    .populate("course", "courseCode courseName")
    .populate("offering", "eligibleGroups")
    .populate("rooms.room", "code building")
    .lean();

const byCourseCode = (a, b) => String(a.course?.courseCode || "").localeCompare(String(b.course?.courseCode || ""), "en", { numeric: true, sensitivity: "base" });

async function loadTerm(id) {
  const term = await AcademicTerm.findById(id).select("year season termStart termEnd").lean();
  if (!term) throw httpError(404, "Academic term not found");
  return term;
}

// GET /api/examPeriods/defaults?academicTerm=&kind= — req TBD (exams) — what the create form starts from.
// 200 -> { academicTerm: { _id, year, season, label }, allowedKinds, existingKinds, kind, sessions, maxExamsPerDay,
//          hasSecondChance }   sessions and hasSecondChance are null when kind is left out.
// 400 academicTerm missing or invalid, kind invalid or not allowed (Midterm in Summer) · 404 term not found.
async function getDefaults(req, res) {
  const { academicTerm, kind } = req.query;
  if (isMissing(academicTerm)) throw httpError(400, "academicTerm is required");
  const term = await loadTerm(readId(academicTerm, "academic term"));
  const allowedKinds = rules.allowedKinds(term.season);
  if (!isMissing(kind)) {
    if (!KINDS.includes(kind)) throw httpError(400, `kind must be one of ${KINDS.join(", ")}`);
    if (!allowedKinds.includes(kind)) throw httpError(400, `A ${term.season} term has no ${kind} period: its Final carries the midterm's weight too.`);
  }
  const existing = await ExamPeriod.find({ academicTerm: term._id }).select("kind").lean();
  res.json({
    success: true,
    data: {
      academicTerm: { _id: term._id, year: term.year, season: term.season, label: termLabel(term) },
      allowedKinds,
      existingKinds: KINDS.filter((k) => existing.some((p) => p.kind === k)),
      kind: isMissing(kind) ? null : kind,
      sessions: isMissing(kind) ? null : rules.defaultSessions(term.season, kind),
      maxExamsPerDay: DEFAULT_MAX_EXAMS_PER_DAY,
      hasSecondChance: isMissing(kind) ? null : rules.hasSecondChance(term.season, kind),
    },
    error: null,
  });
}

// GET /api/examPeriods?academicTerm= — req TBD (exams) — every exam period, or one term's; newest term first,
// Midterm before Final. 200 -> [period with examCounts] · 400 invalid academicTerm.
async function listPeriods(req, res) {
  const filter = {};
  if (!isMissing(req.query.academicTerm)) filter.academicTerm = readId(req.query.academicTerm, "academic term");
  const periods = await ExamPeriod.find(filter).populate("academicTerm", "year season termStart").lean();
  periods.sort(
    (a, b) => (b.academicTerm?.termStart || 0) - (a.academicTerm?.termStart || 0) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)
  );
  const counts = await examCountsFor(periods.map((p) => p._id));
  res.json({ success: true, data: periods.map((p) => formatPeriod(p, counts.get(String(p._id)))), error: null });
}

// GET /api/examPeriods/:id — req TBD (exams) — one exam period with its exam counts and exam days.
// 200 -> period + examDays [{ date, weekday }] · 400 invalid id · 404 not found.
async function getPeriod(req, res) {
  res.json({ success: true, data: await periodDetail(readId(req.params.id, "exam period")), error: null });
}

// POST /api/examPeriods — req TBD (exams) — create a term's Midterm or Final period, with an Unplaced exam for every
// published offering of the term.
// Body: { academicTerm, kind, startDate, endDate, excludedDates?: [{ date, label }], sessions?, maxExamsPerDay? }.
// sessions left out -> the season's defaults (GET /defaults).
// 201 -> period (as GET /:id) · 400 invalid fields (all listed), Midterm for a Summer term, Midterm not before Final
// · 404 term not found · 409 the term already has a period of this kind.
async function createPeriod(req, res) {
  const body = req.body || {};
  const problems = [];
  if (isMissing(body.academicTerm)) problems.push("academicTerm is required.");
  else if (!mongoose.isValidObjectId(body.academicTerm)) problems.push("academicTerm is not a valid id.");
  if (isMissing(body.kind)) problems.push("kind is required.");
  else if (!KINDS.includes(body.kind)) problems.push(`kind must be one of ${KINDS.join(", ")}.`);
  if (problems.length > 0) throw httpError(400, problems.join(" "));

  const term = await loadTerm(body.academicTerm);
  const { kind } = body;
  if (!rules.allowedKinds(term.season).includes(kind)) {
    throw httpError(400, `A ${term.season} term has no ${kind} period: its Final carries the midterm's weight too.`);
  }
  const input = readPeriodInput(body, term, kind);

  const duplicate = `${termLabel(term)} already has a ${kind} period.`;
  if (await ExamPeriod.exists({ academicTerm: term._id, kind })) throw httpError(409, duplicate);
  await checkOrderWithOtherPeriod(term._id, kind, input);

  let period;
  try {
    period = await ExamPeriod.create({ academicTerm: term._id, kind, ...input });
  } catch (error) {
    if (error?.code === 11000) throw httpError(409, duplicate);
    throw error;
  }
  await rules.syncExams(period);
  res.status(201).json({ success: true, data: await periodDetail(period._id), error: null });
}

// PATCH /api/examPeriods/:id — req TBD (exams) — change a period's dates, holidays, sessions or maxExamsPerDay.
// Body: any of { startDate, endDate, excludedDates, sessions, maxExamsPerDay } + confirm?. The term and kind can't
// change. Scheduled exams whose day or session the change removes become Unplaced, but only with confirm: true.
// Also adds exams for offerings published since the period was created.
// 200 -> period (as GET /:id) · 400 invalid id or fields, nothing to update, term or kind sent · 404 not found
// · 409 the period is Published, or the change would unplace exams, and confirm isn't true. A confirmed change to a
// Published period sends it back to Generated.
async function updatePeriod(req, res) {
  const id = readId(req.params.id, "exam period");
  const body = req.body || {};
  if (has(body, "academicTerm") || has(body, "kind")) {
    throw httpError(400, "A period's term and kind can't change. Delete the Draft period and create a new one.");
  }
  const sent = EDITABLE_FIELDS.filter((field) => has(body, field));
  if (sent.length === 0) throw httpError(400, `Send at least one field to update: ${EDITABLE_FIELDS.join(", ")}.`);
  const confirm = readConfirm(body);

  const period = await ExamPeriod.findById(id).lean();
  if (!period) throw httpError(404, "Exam period not found");
  const term = await loadTerm(period.academicTerm);

  const current = {
    startDate: rules.dayKey(period.startDate),
    endDate: rules.dayKey(period.endDate),
    excludedDates: (period.excludedDates || []).map((holiday) => ({ date: rules.dayKey(holiday.date), label: holiday.label })),
    sessions: period.sessions,
    maxExamsPerDay: period.maxExamsPerDay,
  };
  const input = readPeriodInput({ ...current, ...Object.fromEntries(sent.map((field) => [field, body[field]])) }, term, period.kind);
  await checkOrderWithOtherPeriod(term._id, period.kind, input);

  if (period.status === "Published" && !confirm) {
    throw httpError(409, "This period is published, so students already see its timetable. Send confirm: true to change it; it then goes back to Generated and needs publishing again.");
  }
  const scheduled = await Exam.find({ examPeriod: period._id, status: "Scheduled" }).select("status date session").lean();
  const displaced = rules.displacedExams(scheduled, period.sessions, input);
  if (displaced.length > 0 && !confirm) {
    const count = displaced.length === 1 ? "1 scheduled exam sits" : `${displaced.length} scheduled exams sit`;
    throw httpError(409, `${count} on a day or in a session this change removes. Send confirm: true to unplace them.`);
  }

  // A confirmed change to a Published period takes it back to Generated: students see it again once it is republished.
  const status = period.status === "Published" ? { status: "Generated" } : {};
  await ExamPeriod.updateOne({ _id: period._id }, { $set: { ...input, ...status } }, { runValidators: true });
  if (displaced.length > 0) {
    await Exam.updateMany({ _id: { $in: displaced.map((exam) => exam._id) } }, { $set: rules.UNPLACED("Its day or session was removed from the period") });
  }
  // The sessions may have changed: pair every second-chance sitting again and give it rooms.
  await secondChance.repairSecondChance(period._id);
  await rules.syncExams(period);
  res.json({ success: true, data: await periodDetail(period._id), error: null });
}

// DELETE /api/examPeriods/:id — req TBD (exams) — delete a Draft period and its exams.
// 200 -> { id } · 400 invalid id · 404 not found · 409 the period is Generated or Published.
async function deletePeriod(req, res) {
  const id = readId(req.params.id, "exam period");
  const period = await ExamPeriod.findById(id).select("status").lean();
  if (!period) throw httpError(404, "Exam period not found");
  if (period.status !== "Draft") throw httpError(409, `Only a Draft period can be deleted; this one is ${period.status}.`);
  await Exam.deleteMany({ examPeriod: period._id });
  await ExamChangeLog.deleteMany({ examPeriod: period._id });
  await ExamPeriod.deleteOne({ _id: period._id });
  res.json({ success: true, data: { id: period._id }, error: null });
}

// GET /api/examPeriods/:id/exams?status= — req TBD (exams) — the period's exams, by course code.
// 200 -> [{ _id, course, offering, groups: [{ major, semester, label }], status, date, weekday, session, startTime,
//           endTime, rooms, studentCount, unplacedReason, pinned, secondChanceCount }]
// 400 invalid id or status · 404 period not found.
async function listExams(req, res) {
  const id = readId(req.params.id, "exam period");
  const filter = { examPeriod: id };
  if (!isMissing(req.query.status)) {
    if (!EXAM_STATUSES.includes(req.query.status)) throw httpError(400, `status must be one of ${EXAM_STATUSES.join(", ")}`);
    filter.status = req.query.status;
  }
  const period = await ExamPeriod.findById(id).select("sessions").lean();
  if (!period) throw httpError(404, "Exam period not found");
  const exams = await findExams(filter);
  res.json({ success: true, data: exams.sort(byCourseCode).map((exam) => formatExam(exam, period)), error: null });
}

// PATCH /api/examPeriods/:id/exams/:examId/status — req TBD (exams) — mark a course as having no exam (a bachelor
// project, say), or give it back an exam to place. Either way it leaves the timetable until the next generate.
// Body: { status: "NoExam" | "Unplaced", confirm? }.
// 200 -> the exam (as in GET /:id/exams) · 400 invalid ids or status · 404 period or exam not found
// · 409 the period is Published and confirm isn't true (with confirm it goes back to Generated), or students are on
// the exam's second-chance list.
async function setExamStatus(req, res) {
  const periodId = readId(req.params.id, "exam period");
  const examId = readId(req.params.examId, "exam");
  const body = req.body || {};
  if (!["NoExam", "Unplaced"].includes(body.status)) throw httpError(400, "status must be NoExam or Unplaced");
  const confirm = readConfirm(body);

  const period = await ExamPeriod.findById(periodId).select("status sessions").lean();
  if (!period) throw httpError(404, "Exam period not found");
  const exam = await Exam.findOne({ _id: examId, examPeriod: periodId }).select("status secondChance").lean();
  if (!exam) throw httpError(404, "Exam not found in this period");
  if (period.status === "Published" && !confirm) {
    throw httpError(409, "This period is published, so students already see its timetable. Send confirm: true to change it; it then goes back to Generated and needs publishing again.");
  }
  const secondChanceStudents = exam.secondChance?.students?.length || 0;
  if (body.status === "NoExam" && secondChanceStudents > 0) {
    throw httpError(409, `${secondChanceStudents} student(s) are on this exam's second-chance list. Remove them first.`);
  }

  await Exam.updateOne({ _id: exam._id }, { $set: { ...rules.UNPLACED(null), status: body.status } });
  if (period.status === "Published") await ExamPeriod.updateOne({ _id: period._id }, { $set: { status: "Generated" } });
  await secondChance.repairSecondChance(period._id); // the sittings left in that session share its rooms again
  const [updated] = await findExams({ _id: exam._id });
  res.json({ success: true, data: formatExam(updated, period), error: null });
}

// ?major=CS|DMET&semester=N, either or both. Both problems reported in one 400.
function readGroupFilter(query) {
  const problems = [];
  const filter = {};
  if (!isMissing(query.major)) {
    if (!MAJORS.includes(query.major)) problems.push(`major must be one of ${MAJORS.join(", ")}.`);
    else filter.major = query.major;
  }
  if (!isMissing(query.semester)) {
    const semester = toWholeNumber(query.semester);
    if (!(semester >= 1 && semester <= MAX_SEMESTER)) problems.push(`semester must be a whole number from 1 to ${MAX_SEMESTER}.`);
    else filter.semester = semester;
  }
  if (problems.length > 0) throw httpError(400, problems.join(" "));
  return filter;
}

async function loadContext(id) {
  const ctx = await timetable.loadPeriodContext(readId(id, "exam period"));
  if (!ctx) throw httpError(404, "Exam period not found");
  return ctx;
}

// GET /api/examPeriods/:id/timetable?major=&semester= — req TBD (exams) — the timetable grid, laid out like the
// printed schedules: one block per day (Fridays left out, holidays as labelled empty days), every session with its
// seat line and items ("MET Computer Science 7th Semester - <course>"), then the Unplaced and NoExam exams.
// The filter keeps matching items only; seat totals stay for the whole session.
// 200 -> { period, summary, days, unplaced, noExam } · 400 invalid id, major or semester · 404 not found.
async function getTimetable(req, res) {
  const filter = readGroupFilter(req.query);
  const ctx = await loadContext(req.params.id);
  res.json({ success: true, data: timetable.buildTimetable(ctx, timetable.evaluateContext(ctx), filter), error: null });
}

// GET /api/examPeriods/:id/clashes?type= — req TBD (exams) — the clash report, from the live rosters.
// type: clash | overload | backToBack | secondChanceLoad | unplaced | seats (only that list; the summary always).
// 200 -> { summary: { clashes, overloads, backToBack, secondChanceLoad, unplaced, seatShortfalls,
//          rostersChangedSinceGeneration }, clashes, overloads, backToBack, secondChanceLoad, unplaced, seatShortfalls }
// 400 invalid id or type · 404 not found.
async function getClashes(req, res) {
  const { type } = req.query;
  if (!isMissing(type) && !timetable.REPORT_TYPES.includes(type)) throw httpError(400, `type must be one of ${timetable.REPORT_TYPES.join(", ")}`);
  const ctx = await loadContext(req.params.id);
  const report = await timetable.buildClashReport(ctx, timetable.evaluateContext(ctx), isMissing(type) ? null : type);
  res.json({ success: true, data: report, error: null });
}

// POST /api/examPeriods/:id/generate — req TBD (exams) — build the timetable: place every exam so no student has two
// at once or more than maxExamsPerDay in a day and every session fits the active rooms' seats, give each session's
// exams their rooms, save, and mark the period Generated. An exam that can't be placed is left Unplaced with a reason.
// Body: { keepPinned?: true (Coordinator-moved exams stay where they are), confirm? }.
// 200 -> { period (as GET /:id), stats: { placed, unplaced, clashes, overloads, backToBack, noExam, pinnedKept,
//          seatShortfalls, examsAdded, examsRemoved } }
// 400 invalid id, keepPinned or confirm · 404 not found · 409 the term has no published course offerings (nothing to
// generate), or the period is Published and confirm isn't true.
async function generatePeriod(req, res) {
  const id = readId(req.params.id, "exam period");
  const body = req.body || {};
  const confirm = readConfirm(body);
  let keepPinned = true;
  if (body.keepPinned !== undefined) {
    if (body.keepPinned !== true && body.keepPinned !== false && body.keepPinned !== "true" && body.keepPinned !== "false") {
      throw httpError(400, "keepPinned must be true or false");
    }
    keepPinned = body.keepPinned === true || body.keepPinned === "true";
  }
  const result = await timetable.generate(id, { keepPinned, confirm });
  if (!result) throw httpError(404, "Exam period not found");
  res.json({ success: true, data: { period: await periodDetail(id), stats: result.stats }, error: null });
}

// POST /api/examPeriods/:id/publish — req TBD (exams) — show the timetable to students: the period becomes Published,
// its revision goes up by 1, and every student with an exam or a second-chance sitting in it is notified. After that,
// moves and second-chance changes stay live (and add 1 to the revision); a confirmed edit, NoExam change or regenerate
// sends it back to Generated. Body: { confirm? }.
// 200 -> { period (as GET /:id), notified } · 400 invalid id or confirm · 404 not found · 409 the period is Draft or
// already Published, or exams are Unplaced and confirm isn't true.
async function publishPeriod(req, res) {
  const id = readId(req.params.id, "exam period");
  const result = await publishing.publish(id, { confirm: readConfirm(req.body || {}) });
  if (!result) throw httpError(404, "Exam period not found");
  res.json({ success: true, data: { period: await periodDetail(id), notified: result.notified }, error: null });
}

// GET /api/examPeriods/:id/timetable/download?major=&semester= — req TBD (exams) — the timetable as a PDF, one page per
// exam day like the printed schedules, with the Unplaced and NoExam courses at the end. The footer shows the version
// ("V3"), or "Not published". 200 application/pdf · 400 invalid id, major or semester · 404 not found.
async function downloadTimetable(req, res) {
  const filter = readGroupFilter(req.query);
  const ctx = await loadContext(req.params.id);
  const data = timetable.buildTimetable(ctx, timetable.evaluateContext(ctx), filter);
  const pdf = await PdfService.buildExamTimetablePdf({ ...data, filter });
  const { academicTerm, kind } = data.period;
  const part = [filter.major, filter.semester && `sem${filter.semester}`].filter(Boolean).join("-");
  res.type("application/pdf");
  res.attachment(`exam-timetable-${academicTerm.season}-${academicTerm.year}-${kind}${part ? `-${part}` : ""}.pdf`.toLowerCase());
  res.send(pdf);
}

// GET /api/examPeriods/:id/exams/:examId/secondChance — req TBD (exams) — an exam's second-chance midterm sitting and
// the students on its list.
// 200 -> { examId, course, finalStatus, date, weekday, session, label, startTime, endTime, rooms, students: [{ _id,
//          fullName, studentId, reason, addedAt, addedBy }] }   date..endTime are null while the final is not placed.
// 400 invalid ids · 404 period or exam not found.
async function getSecondChance(req, res) {
  res.json({ success: true, data: await secondChance.secondChanceView(req.params.id, req.params.examId), error: null });
}

// POST /api/examPeriods/:id/exams/:examId/secondChance — req TBD (exams) — put a student who missed the midterm on the
// list: they sit it on the final's day, in the paired second-chance session. Body: { student, reason? (200 chars) }.
// 200 -> as GET · 400 invalid ids, not a Winter/Spring Final, the course has no exam, not a student, not enrolled in
// the course · 404 period, exam or student not found · 409 already on the list.
async function addSecondChanceStudent(req, res) {
  const body = req.body || {};
  const data = await secondChance.addStudent(req.params.id, req.params.examId, body.student, req.user._id, body.reason);
  res.json({ success: true, data, error: null });
}

// DELETE /api/examPeriods/:id/exams/:examId/secondChance/:studentId — req TBD (exams) — take a student off the list.
// 200 -> as GET · 400 invalid ids · 404 period or exam not found, or the student is not on the list.
async function removeSecondChanceStudent(req, res) {
  const data = await secondChance.removeStudent(req.params.id, req.params.examId, req.params.studentId);
  res.json({ success: true, data, error: null });
}

// GET /api/examPeriods/:id/exams/:examId/options — req TBD (exams) — every place the exam could move to (exam day x
// Exam session) with what the move would do, for the live grid ("12 students would now clash").
// 200 -> { exam: { _id, courseCode, courseName, status, date, session, startTime, pinned, studentCount,
//          secondChanceCount }, options: [{ date, weekday, session, startTime, endTime, secondChanceSession, isCurrent,
//          clashes, newClashes, resolvedClashes, overloads, newOverloads, resolvedOverloads, newBackToBack,
//          resolvedBackToBack, newSecondChanceLoad, roomFit, seatsFree }] }
// 400 invalid ids or a NoExam exam · 404 period or exam not found.
async function getMoveOptions(req, res) {
  res.json({ success: true, data: await moves.moveOptions(req.params.id, req.params.examId), error: null });
}

// GET /api/examPeriods/:id/exams/:examId/preview?date=YYYY-MM-DD&session=N — req TBD (exams) — one option in detail,
// with the students it would hurt (clash or over the limit first; at most 100 named, affectedCount is the total).
// 200 -> { exam, option, affectedStudents: [{ _id, fullName, studentId, issues }], affectedCount }
// 400 invalid ids, date or session, not an exam day or an Exam session, a NoExam exam · 404 not found.
async function previewMove(req, res) {
  res.json({ success: true, data: await moves.previewMove(req.params.id, req.params.examId, req.query.date, req.query.session), error: null });
}

// PATCH /api/examPeriods/:id/exams/:examId — req TBD (exams) — move an exam (or place an Unplaced one by hand). Its
// second-chance sitting follows; it is pinned so a regenerate keeps it; rooms of both sessions are assigned again;
// the move is logged. Body: { date, session, reason (required, 200 chars), confirm? }.
// 200 -> { exam (as in GET /:id/exams), impact }
// 400 invalid ids or fields, not an exam day or Exam session, already there, a NoExam exam · 404 not found
// · 409 { data: { impact } } the move creates new clashes or overloads, or doesn't fit the seats, and confirm isn't
//   true (decision D2) · 409 someone else changed the exam meanwhile.
async function moveExam(req, res) {
  const body = req.body || {};
  const result = await moves.moveExam(req.params.id, req.params.examId, { ...body, confirm: readConfirm(body) }, req.user._id);
  if (!result.moved) {
    res.status(409).json({ success: false, data: { impact: result.impact }, error: result.message });
    return;
  }
  const period = await ExamPeriod.findById(req.params.id).select("sessions").lean();
  const [exam] = await findExams({ _id: result.examId });
  res.json({ success: true, data: { exam: formatExam(exam, period), impact: result.impact }, error: null });
}

// GET /api/examPeriods/:id/exams/:examId/history — req TBD (exams) — the exam's moves, newest first.
// 200 -> [{ _id, by: { _id, fullName }, from, to: { date, weekday, session, startTime, endTime, rooms: [code] } (from is
//          null when it was Unplaced), impact, confirmed, reason, createdAt }] · 400 invalid ids · 404 not found.
async function getExamHistory(req, res) {
  res.json({ success: true, data: await moves.history(req.params.id, req.params.examId), error: null });
}

module.exports = {
  getDefaults, listPeriods, getPeriod, createPeriod, updatePeriod, deletePeriod, listExams, setExamStatus, getTimetable, getClashes,
  publishPeriod, downloadTimetable,
  generatePeriod, getSecondChance, addSecondChanceStudent, removeSecondChanceStudent, getMoveOptions, previewMove, moveExam, getExamHistory,
};
