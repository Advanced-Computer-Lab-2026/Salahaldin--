/**
 * services/ExamPlacementService.js
 *
 * Where each exam of a period goes (exam timetabling, req TBD (exams)). Pure: plain data in, placements out, no
 * database, so it can be checked on made-up and real rosters without saving anything.
 *
 * Hard rules (a session that breaks one is never chosen):
 *   - no student has two exams in the same date + session;
 *   - no student has more than maxExamsPerDay exams in a day;
 *   - the session's students fit in the active rooms' seats (rooms are pools several exams can share, so the total
 *     is the only seat limit);
 *   - a student on two second-chance lists never gets both sittings in the same SecondChance session (each sitting
 *     goes in the SecondChance session paired with its final's session, on the final's day).
 * Preferences among the allowed sessions (lower cost wins; ties go to the earlier session):
 *   - fewer students with exams in neighbouring Exam sessions of a day (back to back)   x WEIGHTS.backToBack
 *   - fewer students with another exam that day                                         x WEIGHTS.sameDay
 *   - fewer other exams of the same major + semester that day                          x WEIGHTS.sameGroupDay
 *   - fewer exams already in that session                                               x WEIGHTS.crowd
 *   - big exams a little earlier in the period                                          x WEIGHTS.early
 *   - fewer students over maxExamsPerDay once second-chance sittings are counted        x WEIGHTS.secondChanceLoad
 *
 * How: pinned exams stay where they are (when keepPinned and their day and session still exist); NoExam exams are
 * left out. The rest are placed hardest first (fewest sessions still open, then most exams sharing students, then
 * biggest, then course code), each into its cheapest allowed session. An improvement pass then tries moving and
 * swapping exams while the cost drops, and retries anything still unplaced, for at most MAX_ROUNDS rounds.
 * The same input always gives the same placements.
 *
 * Deliverable: placeExams({ period, exams, rosters, seatsAvailable, keepPinned }), WEIGHTS, REASONS.
 */

const { examDays, dayKey, pairSession } = require("./ExamPeriodService");

const WEIGHTS = { backToBack: 10, sameDay: 3, sameGroupDay: 5, crowd: 1, early: 0.001, secondChanceLoad: 3 };
const REASONS = { clash: "No clash-free session", seats: "Not enough seats in any free session" };
const MAX_ROUNDS = 3;
const EPSILON = 1e-9;

const idOf = (value) => String(value?._id ?? value);
const byCode = (a, b) => a.code.localeCompare(b.code, "en", { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id);

// exams: [{ _id, offering (id or { _id, eligibleGroups }), course?: { courseCode }, status, date, session, pinned,
//          secondChance?: { students: [{ student }] } }]
// rosters: Map offeringId -> Set<studentId>. Returns { placements: [{ examId, status: "Scheduled", date, session,
// pinned } | { examId, status: "Unplaced", unplacedReason }] } for every exam that is not NoExam.
function placeExams({ period, exams, rosters, seatsAvailable = 0, keepPinned = true }) {
  const maxPerDay = period.maxExamsPerDay || 2;
  const days = examDays(period).map(dayKey);
  const examSessions = period.sessions.map((s, i) => (s.kind === "Exam" ? i : -1)).filter((i) => i >= 0);
  const slots = days.flatMap((date, day) => examSessions.map((session, pos) => ({ date, session, day, pos, key: `${date}|${session}` })));
  const slotByKey = new Map(slots.map((slot) => [slot.key, slot]));
  const pairOf = new Map(examSessions.map((session) => [session, pairSession(period.sessions, session)]));

  const list = exams
    .filter((exam) => exam.status !== "NoExam")
    .map((exam) => {
      const roster = [...(rosters.get(idOf(exam.offering)) || [])];
      return {
        id: idOf(exam._id),
        roster,
        rosterSet: new Set(roster),
        scStudents: [...new Set((exam.secondChance?.students || []).map((entry) => idOf(entry.student)))],
        size: roster.length,
        groups: (exam.offering?.eligibleGroups || []).map((g) => `${g.major}|${g.semester}`),
        code: exam.course?.courseCode || "",
        source: exam,
      };
    })
    .sort(byCode);

  // Exams that share students, and how many: neighbours.get(a).get(b) = shared students.
  const neighbours = new Map(list.map((x) => [x.id, new Map()]));
  const examsOfStudent = new Map();
  for (const x of list) {
    for (const student of x.roster) {
      if (!examsOfStudent.has(student)) examsOfStudent.set(student, []);
      examsOfStudent.get(student).push(x.id);
    }
  }
  for (const ids of examsOfStudent.values()) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = [neighbours.get(ids[i]), neighbours.get(ids[j])];
        a.set(ids[j], (a.get(ids[j]) || 0) + 1);
        b.set(ids[i], (b.get(ids[i]) || 0) + 1);
      }
    }
  }

  // Exams whose second-chance lists share students (their sittings must not share a SecondChance session).
  const scNeighbours = new Map(list.map((x) => [x.id, new Set()]));
  const scExamsOfStudent = new Map();
  for (const x of list) {
    for (const student of x.scStudents) {
      if (!scExamsOfStudent.has(student)) scExamsOfStudent.set(student, []);
      scExamsOfStudent.get(student).push(x.id);
    }
  }
  for (const ids of scExamsOfStudent.values()) {
    for (const a of ids) for (const b of ids) if (a !== b) scNeighbours.get(a).add(b);
  }

  // The timetable being built.
  const at = new Map(); // examId -> slot
  const inSlot = new Map(); // slotKey -> count of exams
  const seats = new Map(); // slotKey -> students
  const studentDay = new Map(); // "student|date" -> exams that day
  const groupDay = new Map(); // "major|semester|date" -> exams that day
  const scDay = new Map(); // "student|date" -> second-chance sittings that day
  let scPlaced = 0;
  const bump = (map, key, by) => map.set(key, (map.get(key) || 0) + by);
  const sitsSecondChance = (x, slot) => x.scStudents.length > 0 && pairOf.get(slot.session) !== null;

  function place(x, slot) {
    at.set(x.id, slot);
    bump(inSlot, slot.key, 1);
    bump(seats, slot.key, x.size);
    for (const student of x.roster) bump(studentDay, `${student}|${slot.date}`, 1);
    for (const group of x.groups) bump(groupDay, `${group}|${slot.date}`, 1);
    if (sitsSecondChance(x, slot)) {
      for (const student of x.scStudents) bump(scDay, `${student}|${slot.date}`, 1);
      scPlaced += x.scStudents.length;
    }
  }
  function remove(x) {
    const slot = at.get(x.id);
    at.delete(x.id);
    bump(inSlot, slot.key, -1);
    bump(seats, slot.key, -x.size);
    for (const student of x.roster) bump(studentDay, `${student}|${slot.date}`, -1);
    for (const group of x.groups) bump(groupDay, `${group}|${slot.date}`, -1);
    if (sitsSecondChance(x, slot)) {
      for (const student of x.scStudents) bump(scDay, `${student}|${slot.date}`, -1);
      scPlaced -= x.scStudents.length;
    }
    return slot;
  }

  // null when x may go in slot, else why not: "clash" (a student clash or day limit) or "seats".
  function blocked(x, slot) {
    for (const other of neighbours.get(x.id).keys()) {
      if (at.get(other)?.key === slot.key) return "clash";
    }
    for (const student of x.roster) {
      if ((studentDay.get(`${student}|${slot.date}`) || 0) >= maxPerDay) return "clash";
    }
    if (sitsSecondChance(x, slot)) {
      const pair = pairOf.get(slot.session);
      for (const other of scNeighbours.get(x.id)) {
        const there = at.get(other);
        if (there && there.date === slot.date && pairOf.get(there.session) === pair) return "clash";
      }
    }
    if ((seats.get(slot.key) || 0) + x.size > seatsAvailable) return "seats";
    return null;
  }

  // The cost of x in slot against everything placed now (x itself not placed).
  function cost(x, slot) {
    let total = 0;
    for (const [other, shared] of neighbours.get(x.id)) {
      const there = at.get(other);
      if (!there || there.date !== slot.date) continue;
      total += WEIGHTS.sameDay * shared;
      if (Math.abs(there.pos - slot.pos) === 1) total += WEIGHTS.backToBack * shared;
    }
    for (const group of x.groups) total += WEIGHTS.sameGroupDay * (groupDay.get(`${group}|${slot.date}`) || 0);
    total += WEIGHTS.crowd * (inSlot.get(slot.key) || 0);
    total += WEIGHTS.early * x.size * slot.day;
    if (scPlaced > 0 || x.scStudents.length > 0) total += WEIGHTS.secondChanceLoad * newSecondChanceLoad(x, slot);
    return total;
  }

  // Students who would go over maxExamsPerDay only once second-chance sittings are counted, because x sits here.
  function newSecondChanceLoad(x, slot) {
    const sitting = sitsSecondChance(x, slot) ? new Set(x.scStudents) : null;
    let count = 0;
    const consider = (student) => {
      const finals = studentDay.get(`${student}|${slot.date}`) || 0;
      const sc = scDay.get(`${student}|${slot.date}`) || 0;
      const newFinals = finals + (x.rosterSet.has(student) ? 1 : 0);
      const newSc = sc + (sitting?.has(student) ? 1 : 0);
      const before = finals <= maxPerDay && finals + sc > maxPerDay;
      const after = newFinals <= maxPerDay && newFinals + newSc > maxPerDay;
      if (after && !before) count++;
    };
    if (scPlaced > 0) {
      // Any of x's students may already have a second-chance sitting that day.
      for (const student of x.roster) consider(student);
      for (const student of x.scStudents) if (!x.rosterSet.has(student)) consider(student);
    } else {
      // No sittings placed yet: only x's own second-chance students can go over.
      for (const student of x.scStudents) consider(student);
    }
    return count;
  }

  // The cheapest allowed slot: { slot, cost }, or { reason } when none is allowed.
  function bestSlot(x) {
    let best = null;
    let seatsOnly = false;
    for (const slot of slots) {
      const why = blocked(x, slot);
      if (why === "seats") seatsOnly = true;
      if (why) continue;
      const c = cost(x, slot);
      if (!best || c < best.cost - EPSILON) best = { slot, cost: c };
    }
    return best || { reason: seatsOnly ? REASONS.seats : REASONS.clash };
  }

  // Pinned exams first, where they are.
  const fixed = new Set();
  if (keepPinned) {
    for (const x of list) {
      const exam = x.source;
      const slot = exam.pinned && exam.status === "Scheduled" && exam.date && slotByKey.get(`${dayKey(exam.date)}|${exam.session}`);
      if (!slot) continue;
      place(x, slot);
      fixed.add(x.id);
    }
  }

  // Hardest first.
  const unplaced = new Map(); // examId -> reason
  const pending = list.filter((x) => !fixed.has(x.id));
  while (pending.length > 0) {
    let pick = 0;
    let pickKey = null;
    pending.forEach((x, i) => {
      const open = slots.reduce((n, slot) => n + (blocked(x, slot) ? 0 : 1), 0);
      const key = [open, -neighbours.get(x.id).size, -x.size];
      const better = !pickKey || key[0] - pickKey[0] || key[1] - pickKey[1] || key[2] - pickKey[2];
      if (!pickKey || better < 0) {
        pick = i;
        pickKey = key;
      }
    });
    const [x] = pending.splice(pick, 1);
    const best = bestSlot(x);
    if (best.slot) place(x, best.slot);
    else unplaced.set(x.id, best.reason);
  }

  // Improve: move, swap, retry the unplaced, until a round changes nothing.
  const movable = () => list.filter((x) => !fixed.has(x.id) && at.has(x.id));
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let improved = false;

    for (const x of movable()) {
      const current = remove(x);
      const currentCost = cost(x, current);
      const best = bestSlot(x);
      if (best.slot && best.cost < currentCost - EPSILON) {
        place(x, best.slot);
        improved = true;
      } else {
        place(x, current);
      }
    }

    const candidates = movable();
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const [a, b] = [candidates[i], candidates[j]];
        const [sa, sb] = [at.get(a.id), at.get(b.id)];
        if (sa.key === sb.key) continue;
        remove(a);
        remove(b);
        let before = cost(a, sa);
        place(a, sa);
        before += cost(b, sb);
        remove(a);
        let swapped = false;
        if (!blocked(a, sb)) {
          const afterA = cost(a, sb);
          place(a, sb);
          if (!blocked(b, sa) && afterA + cost(b, sa) < before - EPSILON) {
            place(b, sa);
            swapped = true;
          } else {
            remove(a);
          }
        }
        if (swapped) {
          improved = true;
        } else {
          place(a, sa);
          place(b, sb);
        }
      }
    }

    for (const x of list.filter((y) => unplaced.has(y.id))) {
      const best = bestSlot(x);
      if (!best.slot) continue;
      place(x, best.slot);
      unplaced.delete(x.id);
      improved = true;
    }
    if (!improved) break;
  }

  // Last chance for anything still unplaced (the rounds may have run out), and the reason for what is left.
  for (const x of list.filter((y) => unplaced.has(y.id))) {
    const best = bestSlot(x);
    if (best.slot) {
      place(x, best.slot);
      unplaced.delete(x.id);
    } else {
      unplaced.set(x.id, best.reason);
    }
  }

  return {
    placements: list.map((x) => {
      const slot = at.get(x.id);
      if (slot) return { examId: x.id, status: "Scheduled", date: slot.date, session: slot.session, pinned: fixed.has(x.id) };
      return { examId: x.id, status: "Unplaced", unplacedReason: unplaced.get(x.id) || REASONS.clash };
    }),
  };
}

module.exports = { placeExams, WEIGHTS, REASONS };
