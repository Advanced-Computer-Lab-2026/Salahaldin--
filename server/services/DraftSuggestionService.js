/**
 * services/DraftSuggestionService.js
 *
 * "Suggest a draft" in the advising schedule builder: fills an editable draft automatically, and the Advisor then
 * reviews and edits it as usual (req 62-79 stay the way to change it).
 *
 *  1. Every mandatory course this term offers (failed or unattended, req 61/63) is added first.
 *  2. Each course in the draft that is missing its lecture, tutorial or lab gets a whole group of each: open to the
 *     student's major and semester (req 75), with a seat left in every session, and not overlapping anything the
 *     student already holds or another group of the same course. The course with the fewest workable choices is
 *     placed first, so a tight mandatory course is not crowded out by an easy one.
 *  3. The remaining credit hours are filled with eligible courses (req 70): courses the student has paid or deferred
 *     extra hours for first, then the earliest recommended semester (catching up comes first), core before the rest.
 *     A course is only added when a complete clash-free set of groups with seats exists for it, and only within the
 *     same hour rules as adding it by hand (req 71/73) and the bachelor-project limits (req 60). An optional course
 *     never costs the student a day off they asked for: one that only fits on a new day past those is left out
 *     (notAdded, DAY_OFF_KEPT) and the next candidate is tried.
 *  Among the workable group combinations, the student's preferences (req 57) pick one: avoided days and times,
 *  preferred days and times, preferred groups (array order = priority; the lecture group, or for a course without
 *  lectures its tutorial or lab group) and the number of days off they want. They are preferences, never hard rules
 *  for what must be placed: a course already in the draft, or a mandatory one, still gets a disliked group when only
 *  that fits.
 *
 * Refused (409) while a mandatory-course removal request of the student is Pending: the builder can't go past the
 * mandatory courses until the Coordinator decides (an approved course leaves the draft, a rejected one stays in it).
 *
 * What is already in the draft is kept (courses, groups and seats); the suggestion only adds. The new seats are taken
 * in one guarded batch (CapacityService), and the draft is written only if nobody changed it since it was read; if
 * either fails, the seats are given back. A seat lost to someone else triggers a fresh plan, a few times at most.
 */

const mongoose = require("mongoose");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const SchedulingPreference = require("../models/SchedulingPreference");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const AdvisingScheduleService = require("./AdvisingScheduleService");
const BachelorProjectScheduleService = require("./BachelorProjectScheduleService");
const CapacityService = require("./CapacityService");
const { DAYS } = require("./OfferingSlotsService");

const TYPES = ["Lecture", "Tutorial", "Lab"];
const TYPE_RANK = { Core: 0, Elective: 1, Huma: 2 };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ATTEMPTS = 3; // fresh plans after losing a seat to someone else
const MAX_COMBINATIONS = 5000; // per course; real offerings have a few dozen

// Penalties for a group combination (lower is better). Losing a wanted day off weighs most, then the days and times
// the student wants to avoid, then group order; spreading over a new day is the tie-breaker that keeps days compact.
const PENALTY = {
  lostDayOff: 20,
  avoidedDay: 10,
  avoidedTime: 8,
  notPreferredGroup: 6,
  notPreferredDay: 3,
  groupRank: 2,
  notPreferredTime: 2,
  newDay: 1,
};

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

const idOf = (value) => String(value?._id || value || "");
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const validTime = (slot) => DAYS.includes(slot.day) && TIME.test(slot.startTime || "") && TIME.test(slot.endTime || "") && slot.startTime < slot.endTime;
const groupName = (type, number) => (type === "Lecture" ? `lecture group ${number}` : `${type.toLowerCase()} ${number}`);

/** The student's preferences for the term, cleaned up; null when none were submitted. */
async function readPreferences(student, term) {
  const found = await SchedulingPreference.find({ student: student._id, academicTerm: term._id }).limit(2).lean();
  if (found.length > 1) fail(409, "Multiple scheduling preferences exist for this student and term; resolve them before continuing");
  const doc = found[0];
  if (!doc) return null;
  const days = (list) => new Set((list || []).filter((day) => DAYS.includes(day)));
  const ranges = (list) => (list || []).filter((r) => TIME.test(r?.start || "") && TIME.test(r?.end || "") && r.start < r.end);
  return {
    preferredDays: days(doc.preferredDays),
    avoidedDays: days(doc.avoidedDays),
    preferredTimeRanges: ranges(doc.preferredTimeRanges),
    avoidedTimeRanges: ranges(doc.avoidedTimeRanges),
    preferredGroups: (doc.preferredGroups || []).filter(Number.isInteger),
    desiredDaysOff: Number.isInteger(doc.desiredDaysOff) && doc.desiredDaysOff > 0 ? Math.min(doc.desiredDaysOff, DAYS.length) : null,
  };
}

/**
 * An offering's groups as the builder lists them (req 75): every session of one lecture, tutorial or lab group
 * together. `open`: the student may take it (a lecture group open to their major and semester, or a tutorial/lab of
 * one). `hasSeat`: every session has a seat left and valid times.
 */
function groupsOf(offering, student) {
  const slots = (offering.slots || []).filter((slot) => TYPES.includes(slot.type) && Number.isInteger(slot.groupNumber));
  const hasLectures = slots.some((slot) => slot.type === "Lecture");
  const byKey = new Map();
  for (const slot of slots) {
    const key = `${slot.type}-${slot.groupNumber}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(slot);
  }
  const openLectures = new Set(
    [...byKey.values()]
      .filter((sessions) => sessions[0].type === "Lecture" && AdvisingScheduleService.openToStudent(sessions[0].eligibleGroups, student))
      .map((sessions) => sessions[0].groupNumber)
  );
  const groups = [...byKey.values()].map((sessions) => {
    const [first] = sessions;
    const open = first.type === "Lecture" ? openLectures.has(first.groupNumber) : !hasLectures || openLectures.has(first.lectureGroup);
    return {
      type: first.type,
      groupNumber: first.groupNumber,
      lectureGroup: first.type === "Lecture" ? first.groupNumber : first.lectureGroup ?? null,
      sessions,
      open,
      hasSeat: sessions.every((slot) => validTime(slot) && Number.isFinite(slot.remainingCapacity) && slot.remainingCapacity > 0),
    };
  });
  groups.sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.groupNumber - b.groupNumber);
  return { hasLectures, types: [...new Set(slots.map((slot) => slot.type))], groups };
}

/** How many of the days off the student asked for placing `sessions` next to the days already used would take away. */
function lostDaysOff(sessions, usedDays, prefs) {
  if (!prefs?.desiredDaysOff) return 0;
  const newDays = new Set(sessions.map((s) => s.day).filter((day) => !usedDays.has(day)));
  const workDays = DAYS.length - prefs.desiredDaysOff;
  return Math.max(0, usedDays.size + newDays.size - workDays) - Math.max(0, usedDays.size - workDays);
}

/**
 * Penalty of placing `sessions` next to the days already used. `group`: the group number the student's preferred
 * groups are compared with (the lecture group, or a course without lectures' tutorial or lab group), or null.
 */
function penaltyOf(sessions, group, usedDays, prefs) {
  const newDays = new Set(sessions.map((s) => s.day).filter((day) => !usedDays.has(day)));
  let penalty = newDays.size * PENALTY.newDay;
  if (!prefs) return penalty;
  for (const s of sessions) {
    if (prefs.avoidedDays.has(s.day)) penalty += PENALTY.avoidedDay;
    else if (prefs.preferredDays.size && !prefs.preferredDays.has(s.day)) penalty += PENALTY.notPreferredDay;
    if (prefs.avoidedTimeRanges.some((r) => r.start < s.endTime && s.startTime < r.end)) penalty += PENALTY.avoidedTime;
    else if (prefs.preferredTimeRanges.length && !prefs.preferredTimeRanges.some((r) => r.start <= s.startTime && s.endTime <= r.end)) {
      penalty += PENALTY.notPreferredTime;
    }
  }
  if (group != null && prefs.preferredGroups.length) {
    const rank = prefs.preferredGroups.indexOf(group);
    penalty += rank < 0 ? PENALTY.notPreferredGroup : rank * PENALTY.groupRank;
  }
  penalty += lostDaysOff(sessions, usedDays, prefs) * PENALTY.lostDayOff;
  return penalty;
}

/**
 * Which of the student's preferences one placed session breaks, as short phrases (for the report). `group`: the
 * session's group number when the preferred groups are about it (a lecture, or a course without lectures' tutorial
 * or lab), otherwise null.
 */
function missesOf(session, group, prefs) {
  if (!prefs) return [];
  const misses = [];
  if (prefs.avoidedDays.has(session.day)) misses.push(`${session.day} is a day to avoid`);
  else if (prefs.preferredDays.size && !prefs.preferredDays.has(session.day)) misses.push(`${session.day} is not a preferred day`);
  if (prefs.avoidedTimeRanges.some((r) => r.start < session.endTime && session.startTime < r.end)) misses.push("in a time to avoid");
  else if (prefs.preferredTimeRanges.length && !prefs.preferredTimeRanges.some((r) => r.start <= session.startTime && session.endTime <= r.end)) {
    misses.push("outside the preferred times");
  }
  if (group != null && prefs.preferredGroups.length && !prefs.preferredGroups.includes(group)) {
    misses.push(`group ${group} is not a preferred group`);
  }
  return misses;
}

/**
 * The plan: works on plain copies of the draft's courses and the offerings read for this attempt, and writes nothing.
 */
function makePlanner({ student, prefs, offeringById }) {
  const busy = []; // every session the student holds or is planned to hold: { day, startTime, endTime, courseCode }
  const usedDays = new Set();
  const hold = (slot, courseCode) => {
    if (!validTime(slot)) return;
    busy.push({ day: slot.day, startTime: slot.startTime, endTime: slot.endTime, courseCode });
    usedDays.add(slot.day);
  };
  const daysOffLost = (sessions) => lostDaysOff(sessions, usedDays, prefs);

  function infoOf(entry) {
    const offering = offeringById.get(idOf(entry.offering));
    if (!offering) return null;
    if (!entry.info) entry.info = { offering, ...groupsOf(offering, student) };
    return entry.info;
  }

  // The group numbers the course already holds, by type, read from its slot references.
  function heldGroups(entry) {
    const info = infoOf(entry);
    const held = {};
    for (const assigned of entry.slots) {
      const slot = (info?.offering.slots || []).find((s) => idOf(s._id) === idOf(assigned.slotId));
      if (slot && held[slot.type] === undefined) held[slot.type] = slot;
    }
    return held;
  }

  const missingTypes = (entry) => {
    const info = infoOf(entry);
    if (!info) return [];
    const held = heldGroups(entry);
    return info.types.filter((type) => !held[type]);
  };

  /**
   * Every combination of open groups that gives the course its missing types, each marked as workable or not.
   * A tutorial or lab must belong to the course's lecture group (the held one, or the one picked with it).
   */
  function combinationsFor(entry) {
    const info = infoOf(entry);
    const held = heldGroups(entry);
    const missing = info.types.filter((type) => !held[type]);
    const fixedLecture = held.Lecture?.groupNumber
      ?? [held.Tutorial, held.Lab].find((slot) => slot && slot.lectureGroup != null)?.lectureGroup
      ?? null;
    const lectureChoices = !info.hasLectures
      ? [null]
      : missing.includes("Lecture")
        ? info.groups.filter((g) => g.type === "Lecture" && g.open && (fixedLecture === null || g.groupNumber === fixedLecture)).map((g) => g.groupNumber)
        : [fixedLecture];

    const combos = [];
    for (const lecture of lectureChoices) {
      const choices = missing.map((type) =>
        info.groups.filter((g) => g.type === type && g.open
          && (type === "Lecture" ? g.groupNumber === lecture : !info.hasLectures || g.lectureGroup === lecture))
      );
      if (choices.some((list) => list.length === 0)) continue;
      let partial = [[]];
      for (const list of choices) {
        partial = partial.flatMap((picked) => list.map((group) => [...picked, group]));
        if (partial.length > MAX_COMBINATIONS) partial = partial.slice(0, MAX_COMBINATIONS);
      }
      for (const groups of partial) combos.push({ lectureGroup: lecture, groups });
    }

    for (const combo of combos) {
      const sessions = combo.groups.flatMap((g) => g.sessions);
      combo.sessions = sessions;
      combo.full = combo.groups.some((g) => !g.hasSeat);
      combo.clash = sessions.some((s, i) => busy.some((b) => overlaps(s, b)) || sessions.slice(i + 1).some((t) => overlaps(s, t)));
      combo.workable = !combo.full && !combo.clash;
      // The group the student's preferredGroups are about: the lecture group, or for a course without lectures its
      // tutorial (or lab) group.
      combo.preferenceGroup = combo.lectureGroup
        ?? (info.hasLectures ? null : (combo.groups.find((g) => g.type === "Tutorial") ?? combo.groups[0])?.groupNumber ?? null);
      combo.penalty = combo.workable ? penaltyOf(sessions, combo.preferenceGroup, usedDays, prefs) : Infinity;
      combo.costsDayOff = daysOffLost(sessions) > 0;
      combo.key = combo.groups.map((g) => `${TYPES.indexOf(g.type)}-${String(g.groupNumber).padStart(4, "0")}`).join("|");
    }
    return combos;
  }

  function bestOf(entry) {
    const combos = combinationsFor(entry);
    const workable = combos.filter((c) => c.workable).sort((a, b) => a.penalty - b.penalty || a.key.localeCompare(b.key));
    return { combos, workable };
  }

  // Why a course could not be given its groups, from the combinations that exist.
  function whyNot(entry, combos) {
    const info = infoOf(entry);
    if (!info) return "its offering could not be read";
    if (!combos.length) {
      const missing = missingTypes(entry).map((t) => t.toLowerCase());
      return `no complete ${missing.join(", ")} combination is open to the student's major and semester`;
    }
    if (combos.every((c) => c.full && !c.clash)) return "every group open to the student is full";
    if (combos.every((c) => c.clash && !c.full)) {
      const codes = [...new Set(combos.flatMap((c) => c.sessions.flatMap((s) => busy.filter((b) => overlaps(s, b)).map((b) => b.courseCode))))].filter(Boolean);
      return `every open group clashes with ${codes.length ? codes.join(", ") : "the student's other sessions"}`;
    }
    return "every open group is full or clashes with the student's other sessions";
  }

  function commit(entry, combo, courseCode) {
    entry.newSlots.push(...combo.sessions.map((s) => ({ slotId: s._id, type: s.type })));
    entry.picked.push(...combo.groups.map((g) => ({ type: g.type, groupNumber: g.groupNumber, lectureGroup: combo.lectureGroup })));
    for (const s of combo.sessions) hold(s, courseCode);
  }

  return { hold, infoOf, missingTypes, bestOf, whyNot, commit, busy, usedDays };
}

/** Reads everything one attempt needs, from the database, fresh. */
async function readContext(student, term, schedule) {
  const [prefs, summary, mandatory, eligible] = await Promise.all([
    readPreferences(student, term),
    AdvisingScheduleService.creditHoursSummary(student, schedule),
    AdvisingScheduleService.mandatoryForTerm(student._id, term._id),
    AdvisingScheduleService.listEligibleCourses({ studentId: String(student._id), academicTermId: String(term._id) }),
  ]);
  const entryOfferings = schedule.courses.map((entry) => entry.offering).filter(Boolean);
  const candidateCourses = [
    ...mandatory.offered.map((candidate) => candidate.course._id),
    ...eligible.courses.map((item) => item.course._id),
  ];
  const offerings = await CourseOffering.find({
    $or: [
      { _id: { $in: entryOfferings } },
      { academicTerm: term._id, publicationStatus: "Published", course: { $in: candidateCourses } },
    ],
  })
    .select("course academicTerm publicationStatus slots")
    .populate({ path: "course", model: Course, select: "courseCode courseName creditHours courseType recommendedSemester" })
    .lean();
  const offeringById = new Map(offerings.map((offering) => [idOf(offering._id), offering]));
  const publishedByCourse = new Map(
    offerings
      .filter((offering) => idOf(offering.academicTerm) === idOf(term._id) && offering.publicationStatus === "Published")
      .map((offering) => [idOf(offering.course), offering])
  );
  return { prefs, summary, mandatory, eligible, offeringById, publishedByCourse };
}

/** One attempt: plan from fresh data, take the seats, write the draft. Returns null when a seat was lost meanwhile. */
async function attempt({ student, term, academicTermId }) {
  const { schedule } = await AdvisingScheduleService.readSelectedDraft(student, academicTermId ?? String(term._id));
  const readAt = schedule.updatedAt ?? null;
  const ctx = await readContext(student, term, schedule);
  const { prefs, summary, offeringById, publishedByCourse } = ctx;
  const planner = makePlanner({ student, prefs, offeringById });

  const codeOf = (entry) => offeringById.get(idOf(entry.offering))?.course?.courseCode ?? null;
  const hoursOf = (entry) => offeringById.get(idOf(entry.offering))?.course?.creditHours;
  const entries = schedule.courses.map((entry) => ({
    _id: entry._id,
    course: entry.course,
    offering: entry.offering,
    isMandatory: entry.isMandatory === true,
    slots: (entry.slots || []).map((s) => ({ slotId: s.slotId, type: s.type })),
    newSlots: [],
    picked: [],
    added: false,
  }));
  for (const entry of entries) {
    const offering = offeringById.get(idOf(entry.offering));
    for (const assigned of entry.slots) {
      const slot = (offering?.slots || []).find((s) => idOf(s._id) === idOf(assigned.slotId));
      if (slot) planner.hold(slot, codeOf(entry));
    }
  }

  // 1. Mandatory courses first (req 63).
  const madeMandatory = [];
  for (const candidate of ctx.mandatory.offered) {
    const courseId = idOf(candidate.course._id);
    const existing = entries.find((entry) => idOf(entry.course) === courseId);
    if (existing) {
      if (!existing.isMandatory) {
        existing.isMandatory = true;
        madeMandatory.push(existing);
      }
      continue;
    }
    const offering = publishedByCourse.get(courseId);
    if (!offering) continue; // mandatoryForTerm only lists offered ones; the offering was unpublished meanwhile
    entries.push({
      _id: new mongoose.Types.ObjectId(),
      course: candidate.course._id,
      offering: offering._id,
      isMandatory: true,
      slots: [],
      newSlots: [],
      picked: [],
      added: true,
    });
  }
  // The mandatory courses must fit the bachelor-project limits exactly as when chosen by hand (selectMandatoryCourses).
  await BachelorProjectScheduleService.assertCourseLimits(schedule, term, entries);

  // 2. Groups for every course missing a lecture, tutorial or lab: mandatory first, then the tightest course.
  const unplaced = [];
  let pending = entries.filter((entry) => planner.missingTypes(entry).length > 0 || !planner.infoOf(entry));
  while (pending.length) {
    const options = pending.map((entry) => ({ entry, ...(planner.infoOf(entry) ? planner.bestOf(entry) : { combos: [], workable: [] }) }));
    options.sort((a, b) => Number(b.entry.isMandatory) - Number(a.entry.isMandatory) || a.workable.length - b.workable.length);
    const { entry, combos, workable } = options[0];
    if (workable.length) planner.commit(entry, workable[0], codeOf(entry));
    else unplaced.push({ courseId: entry.course, courseCode: codeOf(entry), isMandatory: entry.isMandatory, reason: planner.whyNot(entry, combos) });
    pending = pending.filter((item) => item !== entry);
  }

  // 3. Fill the remaining hours with eligible courses (req 70, 71, 73).
  let selected = summary.selectedCreditHours
    + entries.filter((entry) => entry.added).reduce((sum, entry) => sum + (Number.isFinite(hoursOf(entry)) ? hoursOf(entry) : 0), 0);
  const limit = Math.min(summary.allowedCreditHours + summary.extraCreditHours, summary.maximumCreditHours);
  const coverage = (courseId) => summary.activeExtraByCourse.get(idOf(courseId)) || 0;
  const projectThisTerm = BachelorProjectScheduleService.thisTerm(schedule, term);
  const inDraft = new Set(entries.map((entry) => idOf(entry.course)));
  const candidates = ctx.eligible.courses
    .filter((item) => !inDraft.has(idOf(item.course._id)) && publishedByCourse.has(idOf(item.course._id)))
    .map((item) => ({ offering: publishedByCourse.get(idOf(item.course._id)) }))
    .sort((a, b) => {
      const ca = a.offering.course;
      const cb = b.offering.course;
      return Number(coverage(cb._id) > 0) - Number(coverage(ca._id) > 0)
        || (ca.recommendedSemester ?? 99) - (cb.recommendedSemester ?? 99)
        || (TYPE_RANK[ca.courseType] ?? 1) - (TYPE_RANK[cb.courseType] ?? 1)
        || ca.courseCode.localeCompare(cb.courseCode);
    });

  const notAdded = [];
  for (const { offering } of candidates) {
    const course = offering.course;
    const hours = course.creditHours;
    const skip = (code, reason) => notAdded.push({ courseId: course._id, courseCode: course.courseCode, creditHours: hours ?? null, code, reason });
    if (!Number.isFinite(hours) || hours < 0) { skip("INVALID_CREDIT_HOURS", "its credit hours are not valid"); continue; }
    const next = selected + hours;
    if (next > limit) { skip("NO_HOURS_LEFT", `it needs ${hours} hours and ${Math.max(limit - selected, 0)} are left`); continue; }
    if ((next > summary.allowedCreditHours || projectThisTerm) && coverage(course._id) < hours) {
      skip("NEEDS_EXTRA_HOURS", projectThisTerm
        ? "a course taken with the bachelor project needs paid or deferred extra hours covering it"
        : "it goes past the allowance and no paid or deferred extra hours cover it");
      continue;
    }
    const entry = { _id: new mongoose.Types.ObjectId(), course: course._id, offering: offering._id, isMandatory: false, slots: [], newSlots: [], picked: [], added: true };
    if (projectThisTerm) {
      const problems = await BachelorProjectScheduleService.courseProblems(schedule, term, [...entries, entry]);
      if (problems.length) { skip("BACHELOR_PROJECT_LIMIT", problems.join(". ")); continue; }
    }
    const { combos, workable } = planner.bestOf(entry);
    if (!workable.length) { skip("NO_WORKABLE_GROUPS", planner.whyNot(entry, combos)); continue; }
    // An optional course must not cost a day off the student asked for: keep the best combination that doesn't.
    const keepsDaysOff = workable.filter((combo) => !combo.costsDayOff);
    if (!keepsDaysOff.length) {
      skip("DAY_OFF_KEPT", `every group that fits would take away one of the ${prefs.desiredDaysOff} ${prefs.desiredDaysOff === 1 ? "day" : "days"} off the student asked for`);
      continue;
    }
    planner.commit(entry, keepsDaysOff[0], course.courseCode);
    entries.push(entry);
    selected = next;
  }

  // Seats for every newly picked session, taken together; the draft only if nobody changed it since it was read.
  const changes = entries.flatMap((entry) => entry.newSlots.map((s) => ({ offeringId: entry.offering, slotId: s.slotId, delta: 1 })));
  const changed = changes.length > 0 || entries.some((entry) => entry.added) || madeMandatory.length > 0;
  if (changed) {
    const capacity = await CapacityService.applySeatChanges(changes);
    if (!capacity.ok) return null;
    const courses = [...entries.filter((e) => e.isMandatory), ...entries.filter((e) => !e.isMandatory)].map((entry) => ({
      _id: entry._id,
      course: entry.course,
      offering: entry.offering,
      isMandatory: entry.isMandatory,
      slots: [...entry.slots, ...entry.newSlots],
    }));
    const written = await AdvisingStudentSchedule.updateOne(
      { _id: schedule._id, status: { $in: ["Draft", "Reopened"] }, updatedAt: readAt },
      { $set: { courses } }
    );
    if (written.modifiedCount !== 1) {
      await CapacityService.applySeatChanges(changes.map((change) => ({ ...change, delta: -change.delta })));
      fail(409, "The draft changed while the suggestion was being made; reload it and try again");
    }
  }

  // The report the builder shows next to the suggested draft.
  const groupsText = (picked) => picked.map((g) => ({ type: g.type, groupNumber: g.groupNumber }));
  const misses = [];
  for (const entry of entries) {
    for (const s of entry.newSlots) {
      const slot = (planner.infoOf(entry)?.offering.slots || []).find((x) => idOf(x._id) === idOf(s.slotId));
      if (!slot) continue;
      // Preferred groups are about the lecture group, or for a course without lectures its tutorial or lab group.
      const group = slot.type === "Lecture" || !planner.infoOf(entry)?.hasLectures ? slot.groupNumber : null;
      const problems = missesOf(slot, group, prefs);
      if (problems.length) {
        misses.push({
          courseId: entry.course, courseCode: codeOf(entry), type: slot.type, groupNumber: slot.groupNumber,
          day: slot.day, startTime: slot.startTime, endTime: slot.endTime,
          message: `${codeOf(entry)} ${groupName(slot.type, slot.groupNumber)} (${slot.day} ${slot.startTime}–${slot.endTime}): ${problems.join(", ")}`,
        });
      }
    }
  }
  const daysUsed = DAYS.filter((day) => planner.usedDays.has(day));
  const daysOff = DAYS.filter((day) => !planner.usedDays.has(day));
  const finalHours = selected;
  // What the Advisor has to act on: the suggestion never removes what is in the draft, so it can only point these out.
  const warnings = [];
  if (finalHours > limit) {
    warnings.push(`The draft has ${finalHours} credit hours, more than the ${limit} allowed with activated extra hours: the mandatory courses must stay, so remove a non-mandatory course or get extra hours approved.`);
  }
  if (prefs?.desiredDaysOff && daysOff.length < prefs.desiredDaysOff) {
    warnings.push(`The student wanted ${prefs.desiredDaysOff} ${prefs.desiredDaysOff === 1 ? "day" : "days"} off; the draft leaves ${daysOff.length ? daysOff.join(", ") : "none"}.`);
  }
  for (const item of unplaced.filter((u) => u.isMandatory)) {
    warnings.push(`${item.courseCode} is mandatory but has no lecture, tutorial and lab that fit: ${item.reason}.`);
  }
  const suggestion = {
    changed,
    preferencesUsed: Boolean(prefs),
    added: entries.filter((e) => e.added).map((e) => ({
      courseId: e.course, courseCode: codeOf(e), creditHours: hoursOf(e) ?? null, isMandatory: e.isMandatory, groups: groupsText(e.picked),
    })),
    slotsAssigned: entries.filter((e) => !e.added && e.picked.length).map((e) => ({
      courseId: e.course, courseCode: codeOf(e), isMandatory: e.isMandatory, groups: groupsText(e.picked),
    })),
    madeMandatory: madeMandatory.map((e) => ({ courseId: e.course, courseCode: codeOf(e) })),
    unplaced,
    notAdded,
    creditHours: {
      before: summary.selectedCreditHours,
      after: finalHours,
      allowed: summary.allowedCreditHours,
      extra: summary.extraCreditHours,
      maximum: summary.maximumCreditHours,
      remaining: limit - finalHours, // never past the maximum: min(allowed + extra, maximum) - after
    },
    days: {
      used: daysUsed,
      off: daysOff,
      desiredDaysOff: prefs?.desiredDaysOff ?? null,
    },
    preferenceMisses: misses,
    warnings,
  };
  return { scheduleId: schedule._id, suggestion };
}

/**
 * Suggest a draft for an Advising Student (see the top of this file). The draft must already be open (req 62) and
 * editable (Draft or Reopened). Returns { schedule, suggestion }: the saved draft document and what was done.
 */
async function suggestDraft({ user, studentId, academicTermId }) {
  const student = await AdvisingScheduleService.readStudent(studentId);
  AdvisingScheduleService.assertCanEdit(user, student);
  const { term } = await AdvisingScheduleService.readSelectedDraft(student, academicTermId);
  // Like the builder: nothing goes past the mandatory courses while a removal request for one is waiting.
  const pendingRemovals = await MandatoryCourseRemovalRequest.find({ student: student._id, status: "Pending" })
    .populate({ path: "course", model: Course, select: "courseCode" })
    .lean();
  if (pendingRemovals.length) {
    const codes = pendingRemovals.map((request) => request.course?.courseCode).filter(Boolean);
    fail(409, `A mandatory-course removal request${codes.length ? ` for ${codes.join(", ")}` : ""} is waiting for the Coordinator; suggest a draft once it is decided`);
  }

  for (let tries = 0; tries < ATTEMPTS; tries += 1) {
    const result = await attempt({ student, term, academicTermId: String(term._id) });
    if (result) {
      return { schedule: await AdvisingStudentSchedule.findById(result.scheduleId), suggestion: result.suggestion };
    }
  }
  fail(409, "Seats kept being taken by other students while the draft was being suggested; try again in a moment");
}

module.exports = { suggestDraft };
