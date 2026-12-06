/**
 * services/ExamConflictService.js
 *
 * Who is hurt by where the exams sit (exam timetabling, req TBD (exams)). Pure: it takes plain data and never reads
 * the database, so the clash report, the timetable badges, the generator (step 4) and the live move preview (step 6)
 * can all call it as often as they like.
 *
 *   clashes            a student with 2+ sittings in the same date + session              hard
 *   overloads          a student with more than maxExamsPerDay exams in one day           hard (second chances not counted)
 *   backToBack         a student with exams in two neighbouring Exam sessions of a day    soft (SecondChance sessions in
 *                      between are skipped over: 11:00 then 14:30 is back to back)
 *   secondChanceLoad   over maxExamsPerDay only once second-chance sittings are counted  soft
 *   unplaced           Unplaced exams, and Scheduled ones whose day or session is no longer in the period
 *   seatShortfalls     a session whose sittings need more seats than the active rooms have
 *
 * Input: evaluate({ period, exams, rosters, seatsAvailable })
 *   period          { startDate, endDate, excludedDates, sessions: [{ kind }], maxExamsPerDay }
 *   exams           [{ _id, offering, status, date, session, unplacedReason?, secondChance?: { students: [{ student }],
 *                   session } }]   offering may be an id or a populated document
 *   rosters         Map offeringId -> Set<studentId>   (EnrolmentService.rosterByOffering)
 *   seatsAvailable  seats of all active rooms in one session
 *
 * Student and exam ids in the results are strings; dates are "YYYY-MM-DD".
 *
 * Moves (step 6): impactOfMove(ctx, examId, { date, session }) says what moving one exam (its second-chance sitting
 * follows, to the session paired with the new one) would do to its students, by comparing each student's days before
 * and after, with the same rules as evaluate. slotOptions(ctx, examId) does it for every exam day x Exam session, for
 * the live grid. Only the moved exam's students can change, so neither re-runs the whole report.
 *
 * Deliverable: evaluate, placement, slotKey, NOT_IN_PERIOD, impactOfMove, slotOptions.
 */

const { examDays, dayKey, weekdayOf, pairSession } = require("./ExamPeriodService");

const NOT_IN_PERIOD = "Its day or session is no longer in the period";
const EMPTY = new Set();

const idOf = (value) => String(value?._id ?? value);
const slotKey = (date, session) => `${date}|${session}`;

// Where an exam and its second-chance sitting sit, if they sit anywhere valid:
// { date, session, secondChanceSession } or null (Unplaced, NoExam, or a day/session the period no longer has).
function placement(exam, period, validDays) {
  if (exam.status !== "Scheduled" || !exam.date || !Number.isInteger(exam.session)) return null;
  const date = dayKey(exam.date);
  if (!validDays.has(date) || period.sessions[exam.session]?.kind !== "Exam") return null;
  const sc = exam.secondChance;
  const secondChanceSession =
    sc?.students?.length > 0 && Number.isInteger(sc.session) && period.sessions[sc.session]?.kind === "SecondChance" ? sc.session : null;
  return { date, session: exam.session, secondChanceSession };
}

function evaluate({ period, exams, rosters, seatsAvailable = 0 }) {
  const maxPerDay = period.maxExamsPerDay || 2;
  const validDays = new Set(examDays(period).map(dayKey));
  // Position of each Exam session among the Exam sessions only, so back-to-back skips SecondChance sessions.
  const examPosition = new Map();
  period.sessions.forEach((s, i) => s.kind === "Exam" && examPosition.set(i, examPosition.size));

  const sittingsByStudent = new Map(); // student -> [{ examId, date, session, type }]
  const seatsUsed = new Map(); // slotKey -> seats needed
  const studentCounts = new Map(); // examId -> live roster size
  const unplaced = [];
  const add = (student, sitting) => {
    if (!sittingsByStudent.has(student)) sittingsByStudent.set(student, []);
    sittingsByStudent.get(student).push(sitting);
  };

  for (const exam of exams) {
    const examId = idOf(exam._id);
    const roster = rosters.get(idOf(exam.offering)) || EMPTY;
    studentCounts.set(examId, roster.size);
    if (exam.status === "NoExam") continue;
    const where = placement(exam, period, validDays);
    if (!where) {
      unplaced.push({ examId, unplacedReason: exam.status === "Scheduled" ? NOT_IN_PERIOD : exam.unplacedReason || null });
      continue;
    }
    for (const student of roster) add(student, { examId, date: where.date, session: where.session, type: "Exam" });
    const key = slotKey(where.date, where.session);
    seatsUsed.set(key, (seatsUsed.get(key) || 0) + roster.size);
    if (where.secondChanceSession !== null) {
      const students = exam.secondChance.students.map((entry) => idOf(entry.student));
      for (const student of students) add(student, { examId, date: where.date, session: where.secondChanceSession, type: "SecondChance" });
      const scKey = slotKey(where.date, where.secondChanceSession);
      seatsUsed.set(scKey, (seatsUsed.get(scKey) || 0) + students.length);
    }
  }

  const clashes = [];
  const overloads = [];
  const backToBack = [];
  const secondChanceLoad = [];
  const issues = new Map(); // examId -> { clashes: Set, overloads: Set, backToBack: Set } of students
  const mark = (examId, kind, student) => {
    if (!issues.has(examId)) issues.set(examId, { clashes: new Set(), overloads: new Set(), backToBack: new Set() });
    issues.get(examId)[kind].add(student);
  };
  const sittingRef = (s) => ({ _id: s.examId, type: s.type });
  const bySession = (a, b) => a.session - b.session;

  for (const [student, sittings] of sittingsByStudent) {
    const bySlot = new Map();
    const byDay = new Map();
    for (const s of sittings) {
      const key = slotKey(s.date, s.session);
      if (!bySlot.has(key)) bySlot.set(key, []);
      bySlot.get(key).push(s);
      if (!byDay.has(s.date)) byDay.set(s.date, []);
      byDay.get(s.date).push(s);
    }
    for (const same of bySlot.values()) {
      if (same.length < 2) continue;
      clashes.push({ student, date: same[0].date, session: same[0].session, exams: same.map(sittingRef) });
      same.forEach((s) => mark(s.examId, "clashes", student));
    }
    for (const [date, day] of byDay) {
      day.sort(bySession);
      const finals = day.filter((s) => s.type === "Exam");
      if (finals.length > maxPerDay) {
        overloads.push({ student, date, exams: finals.map(sittingRef) });
        finals.forEach((s) => mark(s.examId, "overloads", student));
      } else if (day.length > maxPerDay && day.some((s) => s.type === "SecondChance")) {
        secondChanceLoad.push({ student, date, sittings: day.map(sittingRef) });
      }
      for (let i = 1; i < finals.length; i++) {
        const [a, b] = [finals[i - 1], finals[i]];
        if (examPosition.get(b.session) - examPosition.get(a.session) !== 1) continue;
        backToBack.push({ student, date, exams: [sittingRef(a), sittingRef(b)] });
        mark(a.examId, "backToBack", student);
        mark(b.examId, "backToBack", student);
      }
    }
  }

  const seatShortfalls = [];
  for (const [key, needed] of seatsUsed) {
    if (needed <= seatsAvailable) continue;
    const [date, session] = key.split("|");
    seatShortfalls.push({ date, session: Number(session), needed, available: seatsAvailable });
  }

  const byPlace = (a, b) => a.date.localeCompare(b.date) || (a.session ?? 0) - (b.session ?? 0) || a.student?.localeCompare?.(b.student) || 0;
  [clashes, overloads, backToBack, secondChanceLoad, seatShortfalls].forEach((list) => list.sort(byPlace));

  const examIssues = new Map(
    [...issues].map(([examId, sets]) => [examId, { clashes: sets.clashes.size, overloads: sets.overloads.size, backToBack: sets.backToBack.size }])
  );
  return {
    summary: {
      clashes: clashes.length,
      overloads: overloads.length,
      backToBack: backToBack.length,
      secondChanceLoad: secondChanceLoad.length,
      unplaced: unplaced.length,
      seatShortfalls: seatShortfalls.length,
    },
    clashes,
    overloads,
    backToBack,
    secondChanceLoad,
    unplaced,
    seatShortfalls,
    examIssues, // examId -> { clashes, overloads, backToBack } (students affected)
    seatsUsed, // slotKey -> seats needed
    studentCounts, // examId -> live roster size
  };
}

// Everything a move of one exam needs, worked out once: its students, the other sittings of those students, the seats
// the other exams use per session, and where the exam sits now. ctx: { period, exams, rosters, seatsAvailable }.
function moveContext(ctx, examId) {
  const { period, exams, rosters } = ctx;
  const exam = exams.find((e) => idOf(e._id) === String(examId));
  if (!exam) return null;
  const validDays = new Set(examDays(period).map(dayKey));
  const position = new Map();
  period.sessions.forEach((s, i) => s.kind === "Exam" && position.set(i, position.size));

  const roster = rosters.get(idOf(exam.offering)) || EMPTY;
  const scStudents = new Set((exam.secondChance?.students || []).map((entry) => idOf(entry.student)));
  const students = new Set([...roster, ...scStudents]);

  const others = new Map(); // student -> [{ date, session, type }]
  const seatsUsed = new Map(); // slotKey -> seats used by the other exams and sittings
  for (const other of exams) {
    if (other === exam || other.status === "NoExam") continue;
    const where = placement(other, period, validDays);
    if (!where) continue;
    const otherRoster = rosters.get(idOf(other.offering)) || EMPTY;
    const key = slotKey(where.date, where.session);
    seatsUsed.set(key, (seatsUsed.get(key) || 0) + otherRoster.size);
    for (const student of otherRoster) {
      if (!students.has(student)) continue;
      if (!others.has(student)) others.set(student, []);
      others.get(student).push({ date: where.date, session: where.session, type: "Exam" });
    }
    if (where.secondChanceSession !== null) {
      const list = other.secondChance.students.map((entry) => idOf(entry.student));
      const scKey = slotKey(where.date, where.secondChanceSession);
      seatsUsed.set(scKey, (seatsUsed.get(scKey) || 0) + list.length);
      for (const student of list) {
        if (!students.has(student)) continue;
        if (!others.has(student)) others.set(student, []);
        others.get(student).push({ date: where.date, session: where.secondChanceSession, type: "SecondChance" });
      }
    }
  }
  const current = placement(exam, period, validDays);
  return { period, exam, validDays, position, roster, scStudents, students, others, seatsUsed, seatsAvailable: ctx.seatsAvailable || 0, current };
}

// One student's problems on one day, counted as evaluate counts them: clashing slots, overloaded (finals over the
// limit), back-to-back pairs, second-chance load. mine: the moved exam's sittings for this student.
function dayProblems(mc, sittings, date) {
  const day = sittings.filter((s) => s.date === date);
  const bySlot = new Map();
  for (const s of day) bySlot.set(s.session, (bySlot.get(s.session) || 0) + 1);
  const clashes = [...bySlot.values()].filter((n) => n > 1).length;
  const finals = day.filter((s) => s.type === "Exam").sort((a, b) => a.session - b.session);
  const max = mc.period.maxExamsPerDay || 2;
  const overloaded = finals.length > max ? 1 : 0;
  const secondChanceLoad = !overloaded && day.length > max && day.some((s) => s.type === "SecondChance") ? 1 : 0;
  let backToBack = 0;
  for (let i = 1; i < finals.length; i++) if (mc.position.get(finals[i].session) - mc.position.get(finals[i - 1].session) === 1) backToBack++;
  return { clashes, overloaded, backToBack, secondChanceLoad };
}

// The moved exam's sittings for one student, if it sits at `where` ({ date, session, secondChanceSession } or null).
function mySittings(mc, student, where) {
  if (!where) return [];
  const mine = [];
  if (mc.roster.has(student)) mine.push({ date: where.date, session: where.session, type: "Exam", mine: true });
  if (where.secondChanceSession !== null && mc.scStudents.has(student)) mine.push({ date: where.date, session: where.secondChanceSession, type: "SecondChance", mine: true });
  return mine;
}

// The impact of putting the exam at { date, session } (date "YYYY-MM-DD", session an Exam session index).
// { date, weekday, session, startTime, endTime, isCurrent, clashes, newClashes, resolvedClashes, overloads,
//   newOverloads, resolvedOverloads, newBackToBack, resolvedBackToBack, newSecondChanceLoad, roomFit, seatsFree,
//   affected: [{ student, issues }] (students with a problem involving the exam there) }
function impactAt(mc, date, session, { withStudents = false } = {}) {
  const target = { date, session, secondChanceSession: mc.scStudents.size > 0 ? pairSession(mc.period.sessions, session) : null };
  const days = [...new Set([mc.current?.date, date].filter(Boolean))];
  const totals = { clashes: 0, newClashes: 0, resolvedClashes: 0, overloads: 0, newOverloads: 0, resolvedOverloads: 0, newBackToBack: 0, resolvedBackToBack: 0, newSecondChanceLoad: 0 };
  const affected = [];
  for (const student of mc.students) {
    const others = mc.others.get(student) || [];
    const before = [...others, ...mySittings(mc, student, mc.current)];
    const afterMine = mySittings(mc, student, target);
    const after = [...others, ...afterMine];
    const sum = (sittings) =>
      days.reduce((acc, day) => {
        const p = dayProblems(mc, sittings, day);
        return { clashes: acc.clashes + p.clashes, overloaded: acc.overloaded + p.overloaded, backToBack: acc.backToBack + p.backToBack, secondChanceLoad: acc.secondChanceLoad + p.secondChanceLoad };
      }, { clashes: 0, overloaded: 0, backToBack: 0, secondChanceLoad: 0 });
    const b = sum(before);
    const a = sum(after);
    if (a.clashes > b.clashes) totals.newClashes++;
    if (a.clashes < b.clashes) totals.resolvedClashes++;
    if (a.overloaded > b.overloaded) totals.newOverloads++;
    if (a.overloaded < b.overloaded) totals.resolvedOverloads++;
    if (a.backToBack > b.backToBack) totals.newBackToBack++;
    if (a.backToBack < b.backToBack) totals.resolvedBackToBack++;
    if (a.secondChanceLoad > b.secondChanceLoad) totals.newSecondChanceLoad++;

    // Problems involving the exam at the target: a clash with one of its sittings, or a bad target day.
    const there = dayProblems(mc, after, date);
    const clash = afterMine.some((m) => others.some((o) => o.date === m.date && o.session === m.session));
    if (clash) totals.clashes++;
    if (there.overloaded && afterMine.length) totals.overloads++;
    if (withStudents && afterMine.length) {
      const issues = [];
      if (clash) issues.push("clash");
      if (there.overloaded) issues.push("overload");
      if (there.backToBack && mc.roster.has(student)) issues.push("backToBack");
      if (there.secondChanceLoad) issues.push("secondChanceLoad");
      if (issues.length) affected.push({ student, issues });
    }
  }
  const key = slotKey(date, session);
  const seatsFree = mc.seatsAvailable - (mc.seatsUsed.get(key) || 0) - mc.roster.size;
  const scKey = target.secondChanceSession === null ? null : slotKey(date, target.secondChanceSession);
  const scFits = scKey === null || (mc.seatsUsed.get(scKey) || 0) + mc.scStudents.size <= mc.seatsAvailable;
  const s = mc.period.sessions[session];
  return {
    date,
    weekday: weekdayOf(new Date(`${date}T00:00:00.000Z`)),
    session,
    startTime: s?.startTime ?? null,
    endTime: s?.endTime ?? null,
    secondChanceSession: target.secondChanceSession,
    isCurrent: Boolean(mc.current && mc.current.date === date && mc.current.session === session),
    ...totals,
    roomFit: seatsFree >= 0 && scFits,
    seatsFree,
    ...(withStudents ? { affected } : {}),
  };
}

// Is { date, session } somewhere the exam may go: an exam day of the period and an Exam session.
function isExamSlot(mc, date, session) {
  return mc.validDays.has(date) && mc.period.sessions[session]?.kind === "Exam";
}

function impactOfMove(ctx, examId, { date, session }, options = {}) {
  const mc = moveContext(ctx, examId);
  if (!mc || !isExamSlot(mc, date, session)) return null;
  return impactAt(mc, date, session, options);
}

// Every exam day x Exam session, in time order, each with its impact.
function slotOptions(ctx, examId) {
  const mc = moveContext(ctx, examId);
  if (!mc) return null;
  const options = [];
  for (const date of [...mc.validDays].sort()) {
    mc.period.sessions.forEach((s, i) => {
      if (s.kind === "Exam") options.push(impactAt(mc, date, i));
    });
  }
  return { current: mc.current, studentCount: mc.roster.size, secondChanceCount: mc.scStudents.size, options };
}

module.exports = { evaluate, placement, slotKey, NOT_IN_PERIOD, impactOfMove, slotOptions };
