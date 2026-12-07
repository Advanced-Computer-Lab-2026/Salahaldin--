/**
 * services/ExamPeriodService.js
 *
 * The rules of exam periods (exam timetabling, req TBD (exams)): which kinds a term's season allows, the default
 * daily sessions, which session layouts are valid, which days are exam days, the group labels the printed schedules
 * use, and keeping a period's exams in step with the term's published offerings.
 *
 *   Season   Midterm period   Final period                      Second chance
 *   Winter   yes              yes                               yes, in the Final period
 *   Spring   yes              yes                               yes, in the Final period
 *   Summer   no               yes (carries the midterm too)     no
 *
 * Every function but syncExams and bumpPublishedRevision is pure, so the timetable, generator and second-chance steps reuse them.
 *
 * Deliverable: allowedKinds, hasSecondChance, defaultSessions, defaultSessionLabel, sessionLayoutProblems, pairSession,
 * toExamDay, dayKey, weekdayOf, isFriday, examDays, groupLabel, dayLabel, sittingLabel, displacedExams, UNPLACED, syncExams,
 * bumpPublishedRevision.
 */

const CourseOffering = require("../models/CourseOffering");
const ExamPeriod = require("../models/ExamPeriod");
const Exam = require("../models/Exam");

const KINDS_BY_SEASON = { Winter: ["Midterm", "Final"], Spring: ["Midterm", "Final"], Summer: ["Final"] };
const EXAM_LABELS = { Midterm: "Midterm Exam", Final: "Final Exam" };
const SECOND_CHANCE_LABEL = "Second chance MT";
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MAJOR_NAMES = { CS: "MET Computer Science", DMET: "MET Digital Media Engineering" };

// The period kinds a term of this season can have. Summer has no midterm: its final carries the midterm's weight too.
const allowedKinds = (season) => KINDS_BY_SEASON[season] || [];

// Second-chance midterms (for students who missed one) sit during a Winter or Spring Final period.
const hasSecondChance = (season, kind) => kind === "Final" && (season === "Winter" || season === "Spring");

const defaultSessionLabel = (periodKind, sessionKind) => (sessionKind === "SecondChance" ? SECOND_CHANCE_LABEL : EXAM_LABELS[periodKind]);

// The sessions of the university's real schedules: Winter 2026 midterms, Summer 2026 finals, MET Spring 2025 finals.
function defaultSessions(season, kind) {
  const session = (sessionKind, startTime, endTime) => ({ label: defaultSessionLabel(kind, sessionKind), kind: sessionKind, startTime, endTime });
  if (kind === "Midterm") {
    return [session("Exam", "08:30", "10:30"), session("Exam", "11:00", "13:00"), session("Exam", "13:30", "15:30"), session("Exam", "16:00", "18:00")];
  }
  if (!hasSecondChance(season, kind)) return [session("Exam", "09:00", "12:00"), session("Exam", "13:30", "16:30")];
  return [
    session("SecondChance", "08:30", "10:30"),
    session("Exam", "11:00", "14:00"),
    session("Exam", "14:30", "17:30"),
    session("SecondChance", "18:00", "20:00"),
  ];
}

// What is wrong with a list of sessions whose times are already HH:mm. [] when it is a valid layout.
function sessionLayoutProblems(sessions, season, kind) {
  const problems = [];
  sessions.forEach((s, i) => {
    if (s.startTime >= s.endTime) problems.push(`Session ${i + 1} must end after it starts.`);
    const previous = sessions[i - 1];
    if (previous && s.startTime < previous.endTime) {
      problems.push(`Sessions must be in time order without overlapping: session ${i + 1} starts at ${s.startTime}, before session ${i} ends at ${previous.endTime}.`);
    }
  });
  if (!sessions.some((s) => s.kind === "Exam")) problems.push("A period needs at least one Exam session.");
  const secondChance = sessions.some((s) => s.kind === "SecondChance");
  if (secondChance && !hasSecondChance(season, kind)) problems.push("Second-chance sessions belong in a Winter or Spring Final period only.");
  if (!secondChance && hasSecondChance(season, kind)) {
    problems.push("A Winter or Spring Final period needs at least one second-chance session, for students who missed a midterm.");
  }
  return problems;
}

const minutes = (time) => {
  const [h, m] = String(time).split(":").map(Number);
  return h * 60 + m;
};

// The SecondChance session paired with an Exam session: the closest in time (the gap between the two), the earlier
// on a tie. With the default Final sessions an 11:00 final pairs with 08:30 and a 14:30 final with 18:00. null when
// the period has no SecondChance session or examSession is not an Exam session.
function pairSession(sessions, examSession) {
  const exam = sessions[examSession];
  if (!exam || exam.kind !== "Exam") return null;
  let best = null;
  let bestGap = Infinity;
  sessions.forEach((s, i) => {
    if (s.kind !== "SecondChance") return;
    const gap = minutes(s.endTime) <= minutes(exam.startTime) ? minutes(exam.startTime) - minutes(s.endTime) : minutes(s.startTime) - minutes(exam.endTime);
    if (gap < bestGap) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
}

// A period date is a calendar day stored as midnight UTC (like term dates). A value with a time is read as the day it
// falls on in Cairo.
const cairoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });
const toExamDay = (date) => new Date(`${cairoDay.format(date)}T00:00:00.000Z`);
const dayKey = (date) => new Date(date).toISOString().slice(0, 10); // "2027-01-16"
const weekdayOf = (date) => WEEKDAYS[new Date(date).getUTCDay()];
const isFriday = (date) => new Date(date).getUTCDay() === 5;

// The period's exam days, in order: every day from startDate to endDate except Fridays and holidays.
function examDays({ startDate, endDate, excludedDates = [] }) {
  const holidays = new Set(excludedDates.map((holiday) => dayKey(holiday.date)));
  const days = [];
  for (let time = new Date(startDate).getTime(); time <= new Date(endDate).getTime(); time += DAY_MS) {
    const day = new Date(time);
    if (!isFriday(day) && !holidays.has(dayKey(day))) days.push(day);
  }
  return days;
}

const ordinal = (n) => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
  return `${n}${suffix}`;
};

// "MET Computer Science 7th Semester", as on the printed schedules.
const groupLabel = ({ major, semester }) => `${MAJOR_NAMES[major] || major} ${ordinal(semester)} Semester`;

// "Sunday 17 Jan 2027" for a stored day (midnight UTC) or a "2027-01-17" key.
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short", year: "numeric" });
const dayLabel = (date) => dayFormat.format(new Date(typeof date === "string" ? `${date}T00:00:00.000Z` : date)).replace(",", "");

// "Sunday 17 Jan 2027, 11:00", as notifications say when an exam is.
const sittingLabel = (date, startTime) => `${dayLabel(date)}${startTime ? `, ${startTime}` : ""}`;

// The Scheduled exams a change of dates, holidays or sessions leaves without a place: their day is no longer an exam
// day, or their session is gone or has a different kind or time. A changed label alone moves nothing.
function displacedExams(exams, oldSessions, next) {
  const days = new Set(examDays(next).map(dayKey));
  return exams.filter((exam) => {
    if (exam.status !== "Scheduled") return false;
    const before = oldSessions[exam.session];
    const after = next.sessions[exam.session];
    const sameSession = before && after && before.kind === after.kind && before.startTime === after.startTime && before.endTime === after.endTime;
    return !sameSession || !days.has(dayKey(exam.date));
  });
}

// The fields that take an exam out of the timetable (with its second-chance sitting).
const UNPLACED = (reason) => ({
  status: "Unplaced",
  unplacedReason: reason || null,
  date: null,
  session: null,
  rooms: [],
  pinned: false,
  "secondChance.session": null,
  "secondChance.rooms": [],
});

// Adds an Unplaced exam for every published offering of the period's term that has none yet. Exams already there are
// left as they are (an offering unpublished later keeps its exam until the generator drops it). Returns how many
// were added.
async function syncExams(period) {
  const [offerings, exams] = await Promise.all([
    CourseOffering.find({ academicTerm: period.academicTerm, publicationStatus: "Published" }).select("course").lean(),
    Exam.find({ examPeriod: period._id }).select("offering").lean(),
  ]);
  const have = new Set(exams.map((exam) => String(exam.offering)));
  const missing = offerings.filter((offering) => !have.has(String(offering._id)));
  if (missing.length === 0) return 0;
  try {
    await Exam.insertMany(missing.map((offering) => ({ examPeriod: period._id, offering: offering._id, course: offering.course })), { ordered: false });
  } catch (error) {
    // Another request added some of them at the same moment: the unique index kept one of each, which is all we want.
    const writeErrors = error?.writeErrors || [];
    const duplicatesOnly = error?.code === 11000 || (writeErrors.length > 0 && writeErrors.every((e) => (e.code ?? e.err?.code) === 11000));
    if (!duplicatesOnly) throw error;
  }
  return missing.length;
}

// A change students can see in a Published period (a move, a second-chance list change) adds 1 to its revision, so
// the printed timetable's version changes. Returns the new revision, or null when the period is not Published.
async function bumpPublishedRevision(periodId) {
  const period = await ExamPeriod.findOneAndUpdate({ _id: periodId, status: "Published" }, { $inc: { revision: 1 } }, { new: true }).select("revision").lean();
  return period ? period.revision : null;
}

module.exports = {
  allowedKinds,
  hasSecondChance,
  defaultSessions,
  defaultSessionLabel,
  sessionLayoutProblems,
  pairSession,
  toExamDay,
  dayKey,
  weekdayOf,
  isFriday,
  examDays,
  groupLabel,
  dayLabel,
  sittingLabel,
  displacedExams,
  UNPLACED,
  syncExams,
  bumpPublishedRevision,
};
