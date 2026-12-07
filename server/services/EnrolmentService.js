/**
 * services/EnrolmentService.js
 *
 * Who is enrolled in a course offering, and in which of its sessions. One place for the rule, so instructors (their
 * group lists) and exam timetabling (who sits which exam, req TBD (exams)) always agree on who takes what.
 *
 * Enrolment is not stored on its own: a student is enrolled in an offering when their schedule for the term holds it,
 * from either
 *   - a Normal Student's assigned schedule (req 30-34), any status, or
 *   - an Advising Student's schedule (req 62-82), any status but "Not Started", since an assigned slot already takes
 *     its seat even before the schedule is processed.
 *
 * Deliverable: loadSchedules(termId, offeringIds?), holdersBySlot(termId, offeringIds), rosterByOffering(termId,
 * offeringIds?), studentEntries(termId, student). Read-only; ids in the results are strings.
 */

const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");

// The term's schedules that hold at least one of these offerings (all the term's schedules when offeringIds is
// omitted), tagged with their kind: [{ kind: "normal" | "advising", student, status, courses }].
async function loadSchedules(termId, offeringIds) {
  const match = { academicTerm: termId };
  if (offeringIds) match["courses.offering"] = { $in: offeringIds };
  const [normal, advising] = await Promise.all([
    NormalStudentSchedule.find(match).select("student status courses").lean(),
    AdvisingStudentSchedule.find({ ...match, status: { $ne: "Not Started" } }).select("student status courses").lean(),
  ]);
  return [...normal.map((schedule) => ({ kind: "normal", ...schedule })), ...advising.map((schedule) => ({ kind: "advising", ...schedule }))];
}

// The schedule's course entries for the offerings asked about (all of them when wanted is null).
const entriesFor = (schedule, wanted) => (schedule.courses || []).filter((entry) => !wanted || wanted.has(String(entry.offering)));

// Session id -> the students holding it this term: [{ student, kind, status }], normal schedules first.
async function holdersBySlot(termId, offeringIds) {
  const wanted = new Set(offeringIds.map(String));
  const holders = new Map();
  for (const schedule of await loadSchedules(termId, offeringIds)) {
    for (const entry of entriesFor(schedule, wanted)) {
      for (const slot of entry.slots || []) {
        const key = String(slot.slotId);
        if (!holders.has(key)) holders.set(key, []);
        holders.get(key).push({ student: String(schedule.student), kind: schedule.kind, status: schedule.status });
      }
    }
  }
  return holders;
}

// Offering id -> the set of student ids enrolled in it this term. Offerings nobody takes are left out.
async function rosterByOffering(termId, offeringIds) {
  const wanted = offeringIds ? new Set(offeringIds.map(String)) : null;
  const rosters = new Map();
  for (const schedule of await loadSchedules(termId, offeringIds)) {
    for (const entry of entriesFor(schedule, wanted)) {
      const key = String(entry.offering);
      if (!rosters.has(key)) rosters.set(key, new Set());
      rosters.get(key).add(String(schedule.student));
    }
  }
  return rosters;
}

// One student's course entries this term ([{ offering, slots: [{ slotId, type }] }]), by the same rule: a Normal
// Student's assigned schedule, or an Advising Student's schedule unless it is "Not Started". [] when there is none.
async function studentEntries(termId, student) {
  const schedule =
    student.role === "AdvisingStudent"
      ? await AdvisingStudentSchedule.findOne({ academicTerm: termId, student: student._id, status: { $ne: "Not Started" } }).select("courses").lean()
      : await NormalStudentSchedule.findOne({ academicTerm: termId, student: student._id }).sort({ updatedAt: -1 }).select("courses").lean();
  return schedule?.courses || [];
}

module.exports = { loadSchedules, holdersBySlot, rosterByOffering, studentEntries };
