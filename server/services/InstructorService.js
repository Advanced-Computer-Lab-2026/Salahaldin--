/**
 * services/InstructorService.js
 *
 * Instructors (Sprint 3, new requirement): an instructor logs in with their GUC email and sees their weekly schedule,
 * the tutorial and lab groups they teach, and the students in each group. Read-only.
 *
 * Who teaches what: a course offering names its instructors as plain text (CourseOffering.instructors, typed by the
 * Administrator, req 22). An Instructor account teaches an offering when its full name matches one of those names,
 * ignoring letter case, extra spaces and a leading title ("Dr.", "Prof.", "Eng."), so "Dr. Amr Talaat",
 * "amr talaat" and "Prof. Amr  Talaat" all name the same instructor. The instructor teaches every session of the
 * offering of their kind: a Lecturer (User.teachingRole) teaches its lectures only, a TA its tutorials and labs only,
 * never both. An offering usually names one of each.
 *
 * Who is in a group: every student whose schedule for the term holds one of the group's sessions, from a Normal
 * Student's assigned schedule (req 30-34) or an Advising Student's schedule (req 62-82, any status but Not Started,
 * since an assigned slot already takes its seat). That rule lives in services/EnrolmentService.js, shared with exam
 * timetabling. Each student row says which kind of schedule it comes from and its status, so a group can be read as
 * "who is in it now".
 *
 * Only published offerings count: an unpublished one has no students and is not taught yet (req 27).
 *
 * Deliverable: schedule(user, academicTermId), groups(user, academicTermId), groupStudents(user, offeringId, type,
 * groupNumber), and instructorsOfStudent(student) for office hours (AppointmentService). Each throws a 400/404 error
 * with statusCode set.
 */

const mongoose = require("mongoose");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const User = require("../models/User");
const { getCurrentTerm } = require("./WorkflowStatusService");
const { holdersBySlot, studentEntries } = require("./EnrolmentService");

const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const TYPE_ORDER = ["Lecture", "Tutorial", "Lab"];
const GROUP_TYPES = ["Tutorial", "Lab"]; // the groups an instructor looks into ("tutorial groups"); labs are practical groups
// What each kind of instructor teaches. An account without a teaching role teaches nothing until it is given one.
const TEACHES = { Lecturer: ["Lecture"], TA: ["Tutorial", "Lab"] };
const typesFor = (user) => TEACHES[user.teachingRole] || [];

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

// "Dr. Amr  Talaat" -> "amr talaat": the name without a title, spaces or case, so the same person always matches.
function nameKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/^\s*(dr|prof|eng)\.?\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function readObjectId(value, label) {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) fail(400, `Invalid ${label}`);
  return value;
}

const termView = (term) => ({ _id: term._id, year: term.year, season: term.season, label: `${term.season} ${term.year}` });

// The term asked for, or the current one (the latest that has already started).
async function readTerm(academicTermId) {
  if (academicTermId !== undefined && academicTermId !== "") {
    const term = await AcademicTerm.findById(readObjectId(academicTermId, "academicTermId")).lean();
    if (!term) fail(404, "Academic term not found");
    return term;
  }
  const term = await getCurrentTerm();
  if (!term) fail(404, "No academic term exists yet");
  return term;
}

// The published offerings of the term that name this instructor, with their course.
async function myOfferings(user, termId) {
  const key = nameKey(user.fullName);
  const offerings = await CourseOffering.find({ academicTerm: termId, publicationStatus: "Published" })
    .populate({ path: "course", model: Course, select: "courseCode courseName creditHours" })
    .lean();
  const types = typesFor(user);
  return offerings
    .filter((offering) => (offering.instructors || []).some((name) => nameKey(name) === key))
    .filter((offering) => (offering.slots || []).some((slot) => types.includes(slot.type)))
    .sort((a, b) => String(a.course?.courseCode || "").localeCompare(String(b.course?.courseCode || ""), "en", { numeric: true }));
}

const courseView = (course) => (course ? { _id: course._id, courseCode: course.courseCode, courseName: course.courseName, creditHours: course.creditHours ?? null } : null);
const sessionView = (slot) => ({
  slotId: slot._id,
  day: slot.day,
  startTime: slot.startTime,
  endTime: slot.endTime,
  room: slot.room ?? null,
});
const bySession = (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || String(a.startTime).localeCompare(String(b.startTime));

// The slots of one group: its type and number, and for a tutorial or lab the lecture group it belongs to.
function groupsOf(offering, types) {
  const groups = new Map();
  for (const slot of offering.slots || []) {
    if (!types.includes(slot.type)) continue;
    const key = `${slot.type}-${slot.groupNumber}`;
    if (!groups.has(key)) groups.set(key, { type: slot.type, groupNumber: slot.groupNumber, lectureGroup: slot.lectureGroup ?? null, slots: [] });
    groups.get(key).slots.push(slot);
  }
  return [...groups.values()].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.groupNumber - b.groupNumber);
}

// The distinct students across a group's sessions (a student usually holds every session of their group).
function studentsIn(group, holders) {
  const found = new Map();
  for (const slot of group.slots) for (const holder of holders.get(String(slot._id)) || []) found.set(holder.student, holder);
  return [...found.values()];
}

// GET /api/instructors/me/schedule
async function schedule(user, academicTermId) {
  const term = await readTerm(academicTermId);
  const offerings = await myOfferings(user, term._id);
  const types = typesFor(user);
  const sessions = offerings
    .flatMap((offering) =>
      (offering.slots || []).filter((slot) => types.includes(slot.type)).map((slot) => ({
        offeringId: offering._id,
        course: courseView(offering.course),
        type: slot.type,
        groupNumber: slot.groupNumber,
        lectureGroup: slot.type === "Lecture" ? null : slot.lectureGroup ?? null,
        ...sessionView(slot),
      }))
    )
    .sort((a, b) => bySession(a, b) || String(a.course?.courseCode || "").localeCompare(String(b.course?.courseCode || "")));
  return {
    instructor: { _id: user._id, fullName: user.fullName, gucEmail: user.gucEmail, teachingRole: user.teachingRole ?? null },
    academicTerm: termView(term),
    courses: offerings.map((offering) => ({ offeringId: offering._id, course: courseView(offering.course) })),
    sessions,
  };
}

// GET /api/instructors/me/groups
async function groups(user, academicTermId) {
  const term = await readTerm(academicTermId);
  const offerings = await myOfferings(user, term._id);
  const holders = await holdersBySlot(term._id, offerings.map((offering) => offering._id));
  // A TA's tutorial and lab groups; a Lecturer has none (their lecture groups are in the schedule).
  const groupTypes = GROUP_TYPES.filter((type) => typesFor(user).includes(type));
  const rows = offerings.flatMap((offering) =>
    groupsOf(offering, groupTypes).map((group) => ({
      offeringId: offering._id,
      course: courseView(offering.course),
      type: group.type,
      groupNumber: group.groupNumber,
      lectureGroup: group.lectureGroup,
      sessions: group.slots.map(sessionView).sort(bySession),
      studentCount: studentsIn(group, holders).length,
      maxCapacity: Math.min(...group.slots.map((slot) => slot.maxCapacity ?? Infinity)),
    }))
  );
  return { academicTerm: termView(term), groups: rows };
}

// GET /api/instructors/me/groups/:offeringId/:type/:groupNumber/students
async function groupStudents(user, offeringId, type, groupNumber) {
  readObjectId(offeringId, "offeringId");
  const kind = TYPE_ORDER.find((t) => t.toLowerCase() === String(type || "").toLowerCase());
  if (!kind) fail(400, "type must be Lecture, Tutorial or Lab");
  const number = Number(groupNumber);
  if (!Number.isInteger(number) || number < 1) fail(400, "groupNumber must be a whole number from 1");

  const offering = await CourseOffering.findById(offeringId).populate({ path: "course", model: Course, select: "courseCode courseName creditHours" }).lean();
  // Someone else's offering answers the same 404 as a missing one: an instructor sees only their own groups.
  if (!offering || offering.publicationStatus !== "Published" || !(offering.instructors || []).some((name) => nameKey(name) === nameKey(user.fullName))) {
    fail(404, "You don't teach this course offering");
  }
  // A Lecturer opens only lecture groups and a TA only tutorials and labs: the other kind is not theirs to teach.
  if (!typesFor(user).includes(kind)) fail(404, `You don't teach ${kind.toLowerCase()}s: ${user.teachingRole === "TA" ? "TAs teach tutorials and labs" : "lecturers teach lectures"}`);
  const group = groupsOf(offering, [kind]).find((g) => g.groupNumber === number);
  if (!group) fail(404, `${offering.course?.courseCode || "This course"} has no ${kind.toLowerCase()} group ${number}`);

  const holders = await holdersBySlot(offering.academicTerm, [offering._id]);
  const inGroup = studentsIn(group, holders);
  const people = await User.find({ _id: { $in: inGroup.map((h) => h.student) } })
    .select("fullName gucEmail studentId major currentSemester role isActive")
    .lean();
  const byId = new Map(people.map((p) => [String(p._id), p]));
  const students = inGroup
    .map((holder) => {
      const p = byId.get(holder.student);
      if (!p) return null;
      return {
        _id: p._id,
        fullName: p.fullName,
        studentId: p.studentId ?? null,
        gucEmail: p.gucEmail,
        major: p.major ?? null,
        currentSemester: p.currentSemester ?? null,
        studentType: p.role === "AdvisingStudent" ? "Advising" : "Normal",
        scheduleStatus: holder.status,
        isActive: p.isActive !== false,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const term = await AcademicTerm.findById(offering.academicTerm).lean();
  return {
    academicTerm: term ? termView(term) : null,
    group: {
      offeringId: offering._id,
      course: courseView(offering.course),
      type: kind,
      groupNumber: number,
      lectureGroup: kind === "Lecture" ? null : group.lectureGroup,
      sessions: group.slots.map(sessionView).sort(bySession),
      maxCapacity: Math.min(...group.slots.map((slot) => slot.maxCapacity ?? Infinity)),
    },
    studentCount: students.length,
    students,
  };
}

// The instructors who teach this student in the current term (office hours: a student books only their own
// instructors). An instructor teaches the student when they are named on an offering in the student's schedule and
// the student holds a session of their kind there: a lecture for a Lecturer, a tutorial or lab for a TA.
// [{ instructor: { _id, fullName, gucEmail, role, teachingRole }, courses: [{ _id, courseCode, courseName, creditHours }] }],
// active accounts with a teaching role only. [] when there is no term or no schedule.
async function instructorsOfStudent(student) {
  const term = await getCurrentTerm();
  if (!term) return [];
  const entries = await studentEntries(term._id, student);
  if (entries.length === 0) return [];
  const heldTypes = new Map(entries.map((entry) => [String(entry.offering), new Set((entry.slots || []).map((slot) => slot.type))]));
  const offerings = await CourseOffering.find({ _id: { $in: [...heldTypes.keys()] }, publicationStatus: "Published" })
    .select("course instructors")
    .populate({ path: "course", model: Course, select: "courseCode courseName creditHours" })
    .lean();
  const named = new Set(offerings.flatMap((offering) => (offering.instructors || []).map(nameKey)));
  if (named.size === 0) return [];

  const instructors = await User.find({ role: "Instructor", isActive: { $ne: false }, teachingRole: { $in: Object.keys(TEACHES) } })
    .select("fullName gucEmail role teachingRole")
    .lean();
  return instructors
    .filter((instructor) => named.has(nameKey(instructor.fullName)))
    .map((instructor) => {
      const key = nameKey(instructor.fullName);
      const types = typesFor(instructor);
      const courses = offerings
        .filter((offering) => (offering.instructors || []).some((name) => nameKey(name) === key))
        .filter((offering) => types.some((type) => heldTypes.get(String(offering._id))?.has(type)))
        .map((offering) => courseView(offering.course))
        .filter(Boolean)
        .sort((a, b) => String(a.courseCode).localeCompare(String(b.courseCode), "en", { numeric: true }));
      return { instructor, courses };
    })
    .filter((row) => row.courses.length > 0)
    .sort((a, b) => a.instructor.fullName.localeCompare(b.instructor.fullName));
}

module.exports = { nameKey, schedule, groups, groupStudents, instructorsOfStudent };
