/**
 * seed/seed.js
 *
 * Fills MongoDB with a complete, consistent test world for USMS (npm run seed).
 * The course brief forbids editing the database during an evaluation, and the
 * app has no sign-up or grade entry, so everything the UI can't create comes
 * from here.
 *
 * ⚠ It WIPES every USMS collection (and all login sessions) first, then
 * inserts fresh data, so it is safe to run again and again. Anything typed into
 * the database by hand is lost each time you run it.
 *
 * What it creates (all passwords are SEED_PASSWORD below):
 *   - Staff: 1 Administrator, 1 Coordinator, 8 Advisors (5 active in the
 *     advising system, 2 never added for req 11, 1 removed for req 12 whose
 *     past actions stay in the activity history).
 *   - 18 Advising Students (the Evaluation DB tab), one in EACH advising
 *     workflow status (req 6), with transcripts, failed/unattended courses,
 *     probation cases, one deactivated account and one with no advisor yet,
 *     plus Tamer Hossam (S11), eligible for an exit exam (req 108), and Malek Hosny (S12, semester 9) and
 *     Rania Sobhy (S13, semester 7), both eligible for the bachelor project with an editable draft (req 60),
 *     Ola Fahmy (S14) and Sherif Nagy (S15), semester 9 with a 24-hour draft, for extra hours (req 83), and
 *     Hazem Lotfy (S16) and Mai Ezzat (S17), whose extra-hours requests wait for the Coordinator (req 87), and
 *     Mostafa Ragab (S18), whose schedule can be processed (req 81).
 *   - 18 Normal Students: 17 placed in standard schedule groups (one of them
 *     deactivated) and one with no group yet.
 *   - Two accounts with REAL inboxes, for the emails of req 2 (password-reset OTP) and req 11/13
 *     (advisor added or removed): Hadwa Hassan (hadwa.hassan@guc.edu.eg, an Advisor not yet in the
 *     advising system, so the Coordinator can add her) and Ahmed Roushdy (ahmed.roushdy@student.guc.edu.eg,
 *     an Advising Student on probation for two semesters, so the req 118 probation warning reaches a real
 *     inbox too). See REAL_EMAILS below.
 *   - The full MET/DMET curriculum, the 8 English/German courses and 10
 *     electives, with prerequisites linked (req 18-21).
 *   - Academic terms from Winter 2025 to Winter 2027; Winter 2026 is the
 *     current term (req 16-17).
 *   - Clash-free course offerings with lecture/tutorial/lab slots for Spring
 *     2026 and Winter 2026. Spring 2027 is deliberately left empty so req 24
 *     (duplicate offerings) can be tested. One offering is unpublished (req 27),
 *     one tutorial has exactly 1 seat left and one is full (req 76-78, 48).
 *   - The 28 real exam rooms (exam timetabling): Exam Hall 1-3, C7.01, C7.02,
 *     D1.001-D1.003 and H1-H20, 3,250 exam seats in all, plus one inactive room.
 *   - Winter 2026 exam periods with the default sessions and an exam for every
 *     published Winter 2026 offering: the Midterm (7-19 Nov 2026) generated and
 *     Published (V1); the Final (16-28 Jan 2027, 25 January a holiday) generated,
 *     not published, with Karim Nabil on CSEN 913's second-chance list and
 *     DMET 902 moved into CSEN 913's session, so he has a clash to fix.
 *   - Standard schedule templates and Normal Student schedules, plus open,
 *     completed, withdrawn and expired swap requests (req 28-39).
 *   - Advising schedules, preferences, slot-change, mandatory-removal,
 *     extra-hours, payment, deferral, refund, wallet, graduation-plan,
 *     exit-exam, notification and activity-history records covering every
 *     status the requirements mention (req 40-126).
 *   - Coordinator and Advisor office hours, one future pending request, and
 *     one future approved appointment for their respective student types.
 *
 * Data conventions (decided here; change them in one place if the team disagrees):
 *   - Credit hours = the curriculum sheet's "Total Hours" column. The sheet's
 *     "0" for DMET 502 in semester 5 is a typo; its semester-7 row says 6.
 *   - Odd recommended semesters are offered in Winter, even ones in Spring;
 *     English/German in every season; electives in Winter and Spring. First- and
 *     second-year maths, physics and programming (SUMMER_CODES) are also offered in Summer.
 *   - Course codes use capitals with one space (CHEMp 102 -> "CHEMP 102"),
 *     matching what POST /api/courses (req 18) stores.
 *   - DMET 502 is one course shared by both majors. Its recommendedSemester is 5
 *     (DMET); CS students take it in semester 7 (see SEMESTER_OVERRIDES).
 *   - Seminar has no code in the sheet, so it is "SEM 1001". English courses
 *     are Core; German, Seminar, MNGT 601 and HUMA 1001 are Huma (req 60).
 *   - Transcript: academicYear is the year the academic year starts (Winter 2025
 *     and Spring 2026 are both 2025). Grades are GUC letters; an UNATTENDED
 *     course is stored as grade "FA" with passed: false (req 61). A course whose
 *     prerequisite was never passed is not in the transcript at all (still remaining).
 *   - Extra hours cost EGP 1,000 per repeated-course hour, EGP 800 per new-course hour (req 83).
 *   - Every other email has ".test" before the @ (admin.test@guc.edu.eg) so emails sent while testing
 *     req 2/13 can never reach a real GUC person. Only the REAL_EMAILS accounts receive real email.
 *   - Winter 2026's advising and swap deadlines are 20 Dec 2026, so deadline-gated features
 *     still work during every sprint evaluation.
 *
 * Deliverable: keep this script in step with the models. It must stay
 * idempotent and must insert through the real Mongoose models so seed data
 * passes the same schema validation as the app.
 */

const mongoose = require("mongoose");
const { connectDB, disconnectDB } = require("../config/db");
const User = require("../models/User");
const AcademicTerm = require("../models/AcademicTerm");
const Course = require("../models/Course");
const CourseOffering = require("../models/CourseOffering");
const StandardScheduleTemplate = require("../models/StandardScheduleTemplate");
const NormalStudentSchedule = require("../models/NormalStudentSchedule");
const AdvisingStudentSchedule = require("../models/AdvisingStudentSchedule");
const SwapRequest = require("../models/SwapRequest");
const SlotChangeRequest = require("../models/SlotChangeRequest");
const MandatoryCourseRemovalRequest = require("../models/MandatoryCourseRemovalRequest");
const ExtraHoursRequest = require("../models/ExtraHoursRequest");
const ExtraHoursSettlement = require("../models/ExtraHoursSettlement");
const WalletTransaction = require("../models/WalletTransaction");
const GraduationPlan = require("../models/GraduationPlan");
const ExitExamRequest = require("../models/ExitExamRequest");
const TranscriptEntry = require("../models/TranscriptEntry");
const SchedulingPreference = require("../models/SchedulingPreference");
const CalendarIntegration = require("../models/CalendarIntegration");
const Notification = require("../models/Notification");
const ScheduleActivityHistory = require("../models/ScheduleActivityHistory");
const Friendship = require("../models/Friendship");
const AdvisorOfficeHours = require("../models/AdvisorOfficeHours");
const Appointment = require("../models/Appointment");
const OfficeHoursService = require("../services/OfficeHoursService");
const Room = require("../models/Room");
const ExamPeriod = require("../models/ExamPeriod");
const Exam = require("../models/Exam");
const ExamChangeLog = require("../models/ExamChangeLog");
const { defaultSessions } = require("../services/ExamPeriodService");

const ALL_MODELS = [
  User, AcademicTerm, Course, CourseOffering, StandardScheduleTemplate, NormalStudentSchedule,
  AdvisingStudentSchedule, SwapRequest, SlotChangeRequest, MandatoryCourseRemovalRequest,
  ExtraHoursRequest, ExtraHoursSettlement, WalletTransaction, GraduationPlan, ExitExamRequest,
  TranscriptEntry, SchedulingPreference, CalendarIntegration, Notification, ScheduleActivityHistory, Friendship,
  AdvisorOfficeHours, Appointment,
  Room, ExamPeriod, Exam, ExamChangeLog,
];

// Every seeded account uses this password (stored in plaintext on purpose — HANDOVER Decision 4).
const SEED_PASSWORD = "usms1234";

const oid = () => new mongoose.Types.ObjectId();
const at = (iso) => new Date(iso);

function nextDateForWeekday(weekday, minimumDate) {
  let date = OfficeHoursService.cairoDateKey(minimumDate);
  for (let offset = 0; offset < 8; offset += 1) {
    const [year, month, day] = date.split("-").map(Number);
    if (new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay() === weekday) return date;
    date = new Date(Date.UTC(year, month - 1, day + 1, 12)).toISOString().slice(0, 10);
  }
  throw new Error(`Could not find a future office-hour date for weekday ${weekday}`);
}

function createAppointmentSeedData() {
  const minimumDate = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const coordinatorDate = nextDateForWeekday(2, minimumDate); // Tuesday
  const advisorDate = nextDateForWeekday(3, minimumDate); // Wednesday
  const coordinatorLocation = "Main Building, Room C-101";
  const advisorLocation = "Engineering Building, Room B-204";
  const pendingId = oid();
  const approvedId = oid();
  const coordinatorStart = OfficeHoursService.localDateTimeToUtc(coordinatorDate, "10:00");
  const advisorStart = OfficeHoursService.localDateTimeToUtc(advisorDate, "13:00");

  // Sprint 3: an instructor hosts office hours for the students they teach this term. CSEN 701's lecturer and TA in
  // Winter 2026 publish hours, and Youssef Hamdy (S19), who takes CSEN 701, has a pending request with the TA.
  const [lecturerName, taName] = offerings.W26["CSEN 701"].instructors;
  const instructorAccount = (name) => INSTRUCTOR_ACCOUNTS.find((user) => user.fullName === name);
  const lecturer = instructorAccount(lecturerName);
  const ta = instructorAccount(taName);
  if (!lecturer || !ta) throw new Error("CSEN 701 (Winter 2026) needs a lecturer and a TA account for the office-hours seed");
  const lecturerLocation = "C7.215";
  const taLocation = "C7.108";
  const taDate = nextDateForWeekday(1, minimumDate); // Monday
  const taStart = OfficeHoursService.localDateTimeToUtc(taDate, "10:00");
  const taPendingId = oid();

  return {
    officeHours: [
      {
        host: lecturer._id,
        officeLocation: lecturerLocation,
        weeklyWindows: [{ dayOfWeek: 0, startTime: "12:00", endTime: "14:00", appointmentDurationMinutes: 20 }],
        blockedDates: [],
        reservations: [],
        revision: 1,
      },
      {
        host: ta._id,
        officeLocation: taLocation,
        weeklyWindows: [{ dayOfWeek: 1, startTime: "10:00", endTime: "12:00", appointmentDurationMinutes: 30 }],
        blockedDates: [],
        reservations: [{ appointment: taPendingId, startAt: taStart, endAt: new Date(taStart.getTime() + 30 * 60000) }],
        revision: 1,
      },
      {
        host: COORDINATOR._id,
        officeLocation: coordinatorLocation,
        weeklyWindows: [{ dayOfWeek: 2, startTime: "10:00", endTime: "12:00", appointmentDurationMinutes: 30 }],
        blockedDates: [],
        reservations: [{ appointment: pendingId, startAt: coordinatorStart, endAt: new Date(coordinatorStart.getTime() + 30 * 60000) }],
        revision: 1,
      },
      {
        host: ADVISORS.A2._id,
        officeLocation: advisorLocation,
        weeklyWindows: [{ dayOfWeek: 3, startTime: "13:00", endTime: "15:00", appointmentDurationMinutes: 30 }],
        blockedDates: [],
        reservations: [{ appointment: approvedId, startAt: advisorStart, endAt: new Date(advisorStart.getTime() + 30 * 60000) }],
        revision: 1,
      },
    ],
    appointments: [
      {
        _id: pendingId,
        student: normal.N01._id,
        host: COORDINATOR._id,
        startAt: coordinatorStart,
        endAt: new Date(coordinatorStart.getTime() + 30 * 60000),
        officeLocation: coordinatorLocation,
        note: "Seeded pending appointment for evaluation.",
        status: "Pending",
        isActive: true,
        history: [{ action: "Requested", fromStatus: null, toStatus: "Pending", actor: normal.N01._id, message: "Seeded pending appointment for evaluation." }],
      },
      {
        _id: approvedId,
        student: advising.S3._id,
        host: ADVISORS.A2._id,
        startAt: advisorStart,
        endAt: new Date(advisorStart.getTime() + 30 * 60000),
        officeLocation: advisorLocation,
        note: "Seeded approved appointment for evaluation.",
        status: "Approved",
        isActive: true,
        history: [
          { action: "Requested", fromStatus: null, toStatus: "Pending", actor: advising.S3._id, message: "Seeded approved appointment for evaluation." },
          { action: "HostApproved", fromStatus: "Pending", toStatus: "Approved", actor: ADVISORS.A2._id, message: "" },
        ],
      },
      {
        _id: taPendingId,
        student: advising.S19._id,
        host: ta._id,
        startAt: taStart,
        endAt: new Date(taStart.getTime() + 30 * 60000),
        officeLocation: taLocation,
        note: "Course choice: CSEN 701 tutorial sheet 4",
        status: "Pending",
        isActive: true,
        history: [{ action: "Requested", fromStatus: null, toStatus: "Pending", actor: advising.S19._id, message: "Course choice: CSEN 701 tutorial sheet 4" }],
      },
    ],
  };
}

// =============================================================================
// 1. Course catalogue — the "MET and DMET Curriculum" tab
// =============================================================================
// [code, name, [lectureHours, tutorialHours, labHours], creditHours, semester, majors, type, prerequisites]
const BOTH = ["CS", "DMET"];
const CS = ["CS"];
const DMET = ["DMET"];

const CURRICULUM = [
  // Semester 1
  ["CSEN 102", "Introduction to Computer Science", [2, 2, 2], 6, 1, BOTH, "Core", []],
  ["MATH 103", "Maths", [4, 4, 0], 8, 1, BOTH, "Core", []],
  ["CHEMP 102", "Chemistry (Practical)", [0, 0, 2], 2, 1, BOTH, "Core", []],
  ["CHEMT 102", "Chemistry (Theory)", [2, 2, 0], 4, 1, BOTH, "Core", []],
  ["PHYS 101", "Physics", [3, 2, 0], 5, 1, BOTH, "Core", []],
  ["EDPT 201", "Production Technology", [1, 2, 0], 3, 1, BOTH, "Core", []],
  // Semester 2
  ["MATH 203", "Mathematics I", [4, 4, 0], 8, 2, BOTH, "Core", ["MATH 103"]],
  ["PHYS 202", "Physics II", [3, 2, 0], 5, 2, BOTH, "Core", ["PHYS 101"]],
  ["CSEN 202", "Introduction to Computer Programming", [2, 2, 2], 6, 2, BOTH, "Core", ["CSEN 102"]],
  ["ENGD 301", "Engineering Drawing & Design", [1, 2, 0], 3, 2, BOTH, "Core", []],
  ["ELCT 201", "Digital Logic Design", [2, 2, 0], 4, 2, BOTH, "Core", []],
  // Semester 3
  ["MATH 301", "Mathematics III", [4, 4, 0], 8, 3, BOTH, "Core", ["MATH 103", "MATH 203"]],
  ["PHYSP 301", "Physics III (Practical)", [0, 0, 2], 2, 3, BOTH, "Core", []],
  ["PHYST 301", "Physics III (Theory)", [3, 2, 0], 5, 3, BOTH, "Core", ["PHYS 101", "PHYS 202"]],
  ["ELCT 301", "Electric Circuits I", [2, 2, 2], 6, 3, BOTH, "Core", []],
  ["CSEN 301", "Data Structures and Algorithms", [2, 2, 2], 6, 3, BOTH, "Core", ["CSEN 102", "CSEN 202"]],
  // Semester 4
  ["MATH 401", "Mathematics IV Probability and Statistics", [2, 2, 0], 4, 4, BOTH, "Core", ["MATH 103", "MATH 203", "MATH 301"]],
  ["CSEN 403", "Concepts of Programming Languages", [2, 2, 0], 4, 4, BOTH, "Core", ["CSEN 202"]],
  ["CSIS 402", "Computer Organization and System Programming", [2, 2, 0], 4, 4, BOTH, "Core", ["ELCT 201"]],
  ["CSEN 401", "Computer Programming Lab", [2, 0, 2], 4, 4, BOTH, "Core", ["CSEN 202", "CSEN 301"]],
  ["ELCT 401", "Electric Circuits II", [2, 2, 2], 6, 4, BOTH, "Core", ["ELCT 301"]],
  ["COMM 401", "Signal and System Theory", [2, 2, 2], 6, 4, BOTH, "Core", ["MATH 103"]],
  // Semester 5
  ["MATH 501", "Mathematics V (Discrete Math)", [2, 2, 0], 4, 5, BOTH, "Core", []],
  ["DMET 501", "Introduction to Media Engineering", [2, 2, 0], 4, 5, BOTH, "Core", ["CSEN 202"]],
  ["CSEN 501", "Data Base I", [2, 2, 2], 6, 5, BOTH, "Core", []],
  ["CSEN 503", "Introduction to Communication Networks", [2, 2, 0], 4, 5, BOTH, "Core", ["CSEN 301"]],
  ["CSEN 605", "Digital System Design", [2, 2, 0], 4, 5, BOTH, "Core", []],
  ["CSEN 502", "Theory of Computation", [4, 2, 0], 6, 5, CS, "Core", ["CSEN 202"]],
  ["DMET 502", "Computer Graphics", [2, 2, 2], 6, 5, BOTH, "Core", ["CSEN 202", "CSEN 301"]],
  // Semester 6
  ["CSEN 601", "Computer System Architecture", [2, 2, 2], 6, 6, BOTH, "Core", ["ELCT 201", "CSIS 402"]],
  ["CSEN 602", "Operating Systems", [2, 2, 0], 4, 6, BOTH, "Core", ["CSEN 301"]],
  ["MNGT 601", "Introduction to Management", [2, 0, 0], 2, 6, BOTH, "Huma", []],
  ["DMET 602", "Network and Media Lab", [2, 0, 2], 4, 6, BOTH, "Core", ["CSEN 503"]],
  ["CSEN 603", "Software Engineering", [2, 0, 2], 4, 6, CS, "Core", []],
  ["CSEN 604", "Data Bases II", [2, 0, 2], 4, 6, CS, "Core", ["CSEN 501"]],
  ["DMET 601", "Web Technologies and Usability", [2, 0, 2], 4, 6, DMET, "Core", ["CSEN 202"]],
  ["DMET 603", "Digital Signal Processing", [2, 2, 0], 4, 6, DMET, "Core", ["COMM 401"]],
  // Semester 7
  ["CSEN 701", "Embedded System Architecture", [3, 2, 0], 5, 7, BOTH, "Core", []],
  ["CSEN 703", "Analysis and Design of Algorithms", [2, 2, 0], 4, 7, CS, "Core", []],
  ["CSEN 702", "Microprocessors", [3, 2, 0], 5, 7, CS, "Core", ["CSEN 601"]],
  ["CSEN 704", "Advanced Computer Lab", [0, 0, 4], 4, 7, CS, "Core", []],
  ["DMET 702", "Visualization and Animation", [3, 2, 2], 7, 7, DMET, "Core", ["CSEN 202", "CSEN 301", "DMET 502"]],
  ["DMET 703", "Video and Audio Technology", [2, 2, 0], 4, 7, DMET, "Core", ["DMET 603"]],
  ["DMET 704", "Multimedia & Networking", [2, 2, 0], 4, 7, DMET, "Core", ["CSEN 503"]],
  ["DMET 706", "Advanced Media Lab", [0, 0, 4], 4, 7, DMET, "Core", []],
  // Semester 9 (semester 8 is the bachelor project)
  ["DMET 901", "Computer Vision", [2, 2, 0], 4, 9, BOTH, "Core", ["DMET 502"]],
  ["CSEN 901", "Artificial Intelligence", [2, 2, 0], 4, 9, CS, "Core", ["CSEN 301"]],
  ["CSEN 903", "Advanced Computer Lab", [0, 0, 4], 4, 9, CS, "Core", []],
  ["DMET 902", "Advanced Video Processing", [2, 2, 0], 4, 9, DMET, "Core", ["DMET 603", "DMET 703"]],
  ["DMET 904", "Advanced Media Lab", [0, 0, 4], 4, 9, DMET, "Core", []],
  // Semester 10
  ["HUMA 1001", "Project Management", [2, 2, 0], 4, 10, BOTH, "Huma", []],
  ["SEM 1001", "Seminar", [2, 0, 0], 2, 10, BOTH, "Huma", []],
  ["CSEN 1001", "Computer and Network Security", [2, 2, 0], 4, 10, CS, "Core", []],
  ["CSEN 1002", "Advanced Computer Lab", [0, 0, 4], 4, 10, CS, "Core", []],
  ["CSEN 1003", "Compiler", [2, 2, 0], 4, 10, CS, "Core", ["CSEN 502"]],
  ["DMET 1001", "Image Processing", [2, 2, 0], 4, 10, DMET, "Core", ["DMET 603"]],
  ["DMET 1002", "Advanced Media Lab", [0, 0, 4], 4, 10, DMET, "Core", []],
  ["DMET 1003", "Audio and Acoustics", [2, 2, 0], 4, 10, DMET, "Core", ["DMET 603", "COMM 401"]],
  // English and German courses ("usually assigned from semesters 1-4"); taught in small tutorial groups
  ["AS 102", "English for Academic Purposes", [0, 2, 0], 2, 1, BOTH, "Core", []],
  ["SM 101", "Scientific Methods", [0, 2, 0], 2, 2, BOTH, "Core", []],
  ["RPW 401", "Research Paper Writing", [0, 2, 0], 2, 3, BOTH, "Core", []],
  ["CPS 402", "Communication and Presentation Skills", [0, 2, 0], 2, 4, BOTH, "Core", []],
  ["DE 101", "German 1", [0, 4, 0], 4, 1, BOTH, "Huma", []],
  ["DE 202", "German 2", [0, 4, 0], 4, 2, BOTH, "Huma", ["DE 101"]],
  ["DE 303", "German 3", [0, 4, 0], 4, 3, BOTH, "Huma", ["DE 202"]],
  ["DE 404", "German 4", [0, 4, 0], 4, 4, BOTH, "Huma", ["DE 303"]],
  // 10 electives (the sheet only says "Elective I/II", so the codes and names are ours)
  ["CSEN 911", "Machine Learning", [2, 2, 0], 4, 9, BOTH, "Elective", ["MATH 401", "CSEN 301"]],
  ["CSEN 912", "Natural Language Processing", [2, 2, 0], 4, 9, BOTH, "Elective", ["CSEN 301"]],
  ["CSEN 913", "Cloud Computing", [2, 2, 0], 4, 9, BOTH, "Elective", ["CSEN 503"]],
  ["CSEN 914", "Mobile Application Development", [2, 2, 0], 4, 9, BOTH, "Elective", ["CSEN 202"]],
  ["CSEN 915", "Blockchain Technologies", [2, 2, 0], 4, 9, BOTH, "Elective", ["CSEN 503"]],
  ["DMET 911", "Game Design and Development", [2, 2, 0], 4, 9, BOTH, "Elective", ["DMET 502"]],
  ["DMET 912", "Augmented and Virtual Reality", [2, 2, 0], 4, 9, BOTH, "Elective", ["DMET 502"]],
  ["DMET 913", "Human-Computer Interaction", [2, 2, 0], 4, 9, BOTH, "Elective", []],
  ["DMET 914", "3D Modelling and Rendering", [2, 2, 0], 4, 9, BOTH, "Elective", ["DMET 502"]],
  ["DMET 915", "Digital Audio Production", [2, 2, 0], 4, 9, BOTH, "Elective", ["DMET 603"]],
];

const LANGUAGE_CODES = ["AS 102", "SM 101", "RPW 401", "CPS 402", "DE 101", "DE 202", "DE 303", "DE 404"];

// First- and second-year maths, physics and programming are also taught in Summer, where students most often retake
// or catch up on them. None of these is still remaining for a semester-9 student, so the graduation-plan and
// exit-exam test cases (Tamer Hossam, Hassan Wael, Salma Yasser, Sherif Nagy, Omar Galal, Rana Sami) are unchanged.
const SUMMER_CODES = ["MATH 103", "MATH 203", "MATH 301", "MATH 401", "PHYS 101", "PHYS 202", "CSEN 102", "CSEN 202"];

function seasonsFor(code, semester, type) {
  if (LANGUAGE_CODES.includes(code)) return ["Winter", "Spring", "Summer"];
  if (type === "Elective") return ["Winter", "Spring"];
  const main = semester % 2 === 1 ? "Winter" : "Spring";
  return SUMMER_CODES.includes(code) ? [main, "Summer"] : [main];
}

// How many separate weekly sessions a declared hour count means: GUC pairs contact hours into
// sessions two at a time (CSEN 102's 2 lecture hours -> 1 weekly session; MATH 103's 4 -> 2
// separate weekly sessions, each still its own slot). 0 hours -> 0 sessions; any hours >= 1
// rounds to at least 1 session (round(1/2) is already 1, so no separate floor is needed).
const sessionsFor = (hours) => Math.round(hours / 2);

// code -> { _id, courseCode, ..., hours: [L, T, Lab] } (hours are only used to build slots)
const courses = {};
for (const [code, name, hours, creditHours, semester, majors, type] of CURRICULUM) {
  courses[code] = {
    _id: oid(),
    courseCode: code,
    courseName: name,
    creditHours,
    courseType: type,
    facultyMajor: majors,
    recommendedSemester: semester,
    offeringSeason: seasonsFor(code, semester, type),
    prerequisites: [],
    hours,
  };
}
for (const [code, , , , , , , prereqs] of CURRICULUM) {
  courses[code].prerequisites = prereqs.map((p) => {
    if (!courses[p]) throw new Error(`Curriculum: unknown prerequisite ${p} for ${code}`);
    return courses[p]._id;
  });
}
const course = (code) => {
  if (!courses[code]) throw new Error(`Unknown course ${code}`);
  return courses[code];
};

// The sheet lists DMET 502 twice: semester 5 for DMET, semester 7 for CS. The catalogue stores one
// recommendedSemester (5), so this override decides when a CS student actually takes it.
const SEMESTER_OVERRIDES = { "DMET 502": { CS: 7 } };
const semesterFor = (c, major) => SEMESTER_OVERRIDES[c.courseCode]?.[major] ?? c.recommendedSemester;

// Courses a student of `major` normally takes in `semester` (no electives).
const coursesFor = (major, semester) =>
  Object.values(courses).filter(
    (c) => semesterFor(c, major) === semester && c.facultyMajor.includes(major) && c.courseType !== "Elective"
  );

// =============================================================================
// 2. People
// =============================================================================
// Every seeded email gets ".test" before the @ ("nour.hassan.test@guc.edu.eg"). Real GUC addresses are
// first.last@..., so without the tag an OTP (req 2) or advisor email (req 13) could reach a real person.
// The only addresses kept as they are: real inboxes the team reads, for testing req 2 and req 11/13 emails.
const REAL_EMAILS = ["hadwa.hassan@guc.edu.eg", "ahmed.roushdy@student.guc.edu.eg"];
const testEmail = (email) => (REAL_EMAILS.includes(email) ? email : email.replace("@", ".test@"));

const staff = (fullName, gucEmail, role, extra = {}) => ({
  _id: oid(), fullName, gucEmail: testEmail(gucEmail), password: SEED_PASSWORD, role, isActive: true, ...extra,
});

const ADMIN = staff("Omar Sherif", "admin@guc.edu.eg", "Administrator");
const COORDINATOR = staff("Laila Mansour", "coordinator@guc.edu.eg", "Coordinator");
const ADVISORS = {
  A1: staff("Nour Hassan", "nour.hassan@guc.edu.eg", "Advisor", { inAdvisingSystem: true }),
  A2: staff("Karim Fawzy", "karim.fawzy@guc.edu.eg", "Advisor", { inAdvisingSystem: true }),
  A3: staff("Mona Saleh", "mona.saleh@guc.edu.eg", "Advisor", { inAdvisingSystem: true }),
  A4: staff("Tarek Adel", "tarek.adel@guc.edu.eg", "Advisor", { inAdvisingSystem: true }),
  A5: staff("Salma Ibrahim", "salma.ibrahim@guc.edu.eg", "Advisor", { inAdvisingSystem: true }),
  // Not in the advising system yet: use this email to test "add an advisor" (req 11).
  A6: staff("Hany Mostafa", "hany.mostafa@guc.edu.eg", "Advisor", { inAdvisingSystem: false }),
  // Removed from the advising system; their past actions remain in the activity history (req 12).
  A7: staff("Rania Gaber", "rania.gaber@guc.edu.eg", "Advisor", { inAdvisingSystem: false }),
  // Real inbox (REAL_EMAILS). Not in the advising system yet: the Coordinator adds her with req 11, and
  // she receives the "added" / "removed" emails (req 13).
  A8: staff("Hadwa Hassan", "hadwa.hassan@guc.edu.eg", "Advisor", { inAdvisingSystem: false }),
  // Sprint 2 evaluation: the advisor of the demo students S19-S26 (docs/EVALUATION_GUIDE.md). Kept apart from the
  // other advisors so the Postman tests that count an advisor's requests are not affected.
  A9: staff("Dina Samir", "dina.samir@guc.edu.eg", "Advisor", { inAdvisingSystem: true }),
};

// Advising Students — one per workflow status (req 6). fails: code -> outcome
//   "F"     failed, no makeup                 "F>F"   failed, failed the first makeup too
//   "F>D"   failed, passed the makeup with D  "FA"    unattended
//   "F>F>D" failed twice, passed the second makeup (only allowed with 1-2 failed courses)
//   "F>F>F" failed the regular exam and both makeups      "F>S"  failed, retaken and passed in Summer
const ADVISING = [
  { key: "S1", studentId: "52-10101", fullName: "Ahmed Roushdy", major: "CS", sem: 5, gpa: 3.85, standing: "Probation", reason: "Probation", advisor: null, active: true, probationRun: 2, email: "ahmed.roushdy@student.guc.edu.eg", fails: { "MATH 203": "F>F>D", "PHYS 202": "F>D" }, status: "Not Started" },
  { key: "S2", studentId: "53-10202", fullName: "Mariam Adel", major: "DMET", sem: 5, gpa: 3.1, standing: "Good Academic Standing", reason: "More Than Two Failed Courses", advisor: "A1", active: false, fails: { "MATH 301": "F>F", "CSEN 301": "F>F", "ELCT 301": "F>D" }, status: "Draft" },
  { key: "S3", studentId: "52-10303", fullName: "Ahmed Samir", major: "CS", sem: 7, gpa: 2.45, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A2", previousAdvisor: "A1", active: true, fails: { "CSEN 503": "FA" }, status: "Ready for Student Review" },
  { key: "S4", studentId: "54-10404", fullName: "Nada Khaled", major: "DMET", sem: 3, gpa: 3.75, standing: "Probation", reason: "Probation", advisor: "A2", active: true, probationRun: 1, fails: { "MATH 103": "F>D" }, status: "Change Request Pending" },
  { key: "S5", studentId: "51-10505", fullName: "Omar Tamer", major: "CS", sem: 7, gpa: 2.9, standing: "Good Academic Standing", reason: "More Than Two Failed Courses", advisor: "A3", active: true, fails: { "MATH 501": "F>F", "CSEN 501": "F>F", "CSEN 503": "F>D", "EDPT 201": "F" }, status: "Pending Approval" },
  { key: "S6", studentId: "51-10606", fullName: "Farah Hesham", major: "DMET", sem: 7, gpa: 2.3, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A3", active: true, fails: { "DMET 501": "FA", "CHEMP 102": "FA" }, status: "Awaiting Payment Choice" },
  { key: "S7", studentId: "50-10707", fullName: "Hassan Wael", major: "CS", sem: 9, gpa: 2.7, standing: "Good Academic Standing", reason: "Transfer", advisor: "A4", active: true, fails: { "CSEN 703": "F>F", "CSEN 602": "F>F>F" }, status: "Deferred to Next Installment" },
  { key: "S8", studentId: "50-10808", fullName: "Salma Yasser", major: "CS", sem: 9, gpa: 3.2, standing: "Good Academic Standing", reason: "More Than Two Failed Courses", advisor: "A4", active: true, fails: { "CSEN 701": "F>F", "CSEN 703": "F>D", "CSEN 704": "F>D", "CSEN 604": "F>F" }, status: "Ready to Process" },
  { key: "S9", studentId: "49-10909", fullName: "Karim Nabil", major: "DMET", sem: 9, gpa: 1.9, standing: "Good Academic Standing", reason: "More Than Two Failed Courses", advisor: "A5", active: true, fails: { "PHYST 301": "F>D", "ELCT 301": "F>S", "MATH 301": "F>D" }, status: "Processed" },
  { key: "S10", studentId: "53-11010", fullName: "Layla Mahmoud", major: "CS", sem: 3, gpa: 3.4, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A5", active: true, fails: { "DE 202": "FA" }, status: "Reopened" },
  // req 108: eligible for an exit exam. Karim Fawzy's student, close to graduating, with exactly ONE remaining
  // failed course: CSEN 603 (Spring only, no prerequisites, so failing it blocks nothing else). No exit-exam request
  // and no schedule yet, so Karim can request one from the student's Exit exam tab.
  // He transferred in, and his transfer credits did not cover two semester-6 Spring courses, so he never took them
  // (notTaken): CSEN 602 Operating Systems (4 h) and MNGT 601 Introduction to Management (2 h). Both are Spring-only and
  // nothing depends on them. With the semester-10 courses (18 h) they fill Spring 2027's 24 h, so CSEN 603 (Spring
  // only) fits in no upcoming term and his graduation plan needs an exit exam for it (req 107-108).
  { key: "S11", studentId: "50-11111", fullName: "Tamer Hossam", major: "CS", sem: 9, gpa: 2.6, standing: "Good Academic Standing", reason: "Transfer", advisor: "A2", active: true, fails: { "CSEN 603": "F>F" }, notTaken: ["CSEN 602", "MNGT 601"], status: "Not Started" },
  // req 60: the bachelor project. Both are eligible (req 59: every course of semesters 1-6 and every English course
  // passed) and have an editable Winter 2026 Draft of two core courses, so the project fits the limits (at most four
  // courses with it: two core, two humanities). Tarek Adel's students (Nour Hassan must keep no extra-hours requests, req 84).
  //  - Malek Hosny, semester 9: the project can be added in Winter (semester 9). His CSEN 901 is covered by deferred
  //    extra hours and CSEN 903 is not, so with the project the validation asks for extra hours for CSEN 903 only.
  //  - Rania Sobhy, semester 7: Winter would be semester 7, so the project is refused there; Spring (semester 8) is fine.
  { key: "S12", studentId: "50-11212", fullName: "Malek Hosny", major: "CS", sem: 9, gpa: 3.0, standing: "Good Academic Standing", reason: "Transfer", advisor: "A4", active: true, fails: {}, status: "Draft" },
  { key: "S13", studentId: "52-11313", fullName: "Rania Sobhy", major: "CS", sem: 7, gpa: 3.3, standing: "Good Academic Standing", reason: "Transfer", advisor: "A4", active: true, fails: {}, status: "Draft" },
  // req 83: extra hours. Both are in semester 9 (allowance 24 h, so "+3" is 27 h) with an editable Winter 2026 Draft
  // of exactly 24 h and no extra hours yet. Salma Ibrahim's students.
  //  - Ola Fahmy is NOT graduating within a year: PHYSP 301 (2 h, unattended before, so EGP 1,000/h) fits within +3;
  //    CSEN 914 (4 h, new, EGP 800/h) would go 1 h past +3 and is refused.
  //  - Sherif Nagy IS graduating within a year (an Accepted graduation plan finishing in Spring 2027): CSEN 914 is
  //    allowed up to 34 h, but CSEN 914 + DMET 911 + DMET 912 (36 h) is refused.
  { key: "S14", studentId: "50-11414", fullName: "Ola Fahmy", major: "CS", sem: 9, gpa: 2.8, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A5", active: true, fails: { "PHYSP 301": "FA" }, status: "Draft" },
  { key: "S15", studentId: "50-11515", fullName: "Sherif Nagy", major: "CS", sem: 9, gpa: 2.5, standing: "Good Academic Standing", reason: "Transfer", advisor: "A5", active: true, fails: {}, status: "Draft" },
  // req 87: the Coordinator's decision. Each already has a Pending extra-hours request for PHYSP 301 (2 h, unattended
  // before, EGP 2,000) that passed req 83's checks: semester 9, a 24-hour draft (allowance 24, so 26 h is within +3).
  // Their schedules wait at Pending Approval. Salma Ibrahim's students.
  //  - Hazem Lotfy: still eligible, so the request can be approved (it then waits for him to pay or defer).
  //  - Mai Ezzat: went on probation after the request (GPA 3.75), so approving it is refused; it can be rejected.
  { key: "S16", studentId: "50-11616", fullName: "Hazem Lotfy", major: "CS", sem: 9, gpa: 2.9, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A5", active: true, fails: { "PHYSP 301": "FA" }, status: "Pending Approval" },
  { key: "S17", studentId: "50-11717", fullName: "Mai Ezzat", major: "CS", sem: 9, gpa: 3.75, standing: "Probation", reason: "Probation", advisor: "A5", active: true, fails: { "PHYSP 301": "FA" }, status: "Pending Approval" },
  // req 81: processing. Tarek Adel's student, semester 9, retaking PHYSP 301 (unattended) on deferred extra hours; his
  // schedule was reviewed (marked Ready) and nothing waits, so it can be processed. Used only by req 81's tests
  // (Hassan Wael, also deferred, is left for req 102's).
  { key: "S18", studentId: "50-11818", fullName: "Mostafa Ragab", major: "CS", sem: 9, gpa: 2.6, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A4", active: true, fails: { "PHYSP 301": "FA" }, status: "Deferred to Next Installment" },

  // ---- Sprint 2 evaluation demo students (Dina Samir's). Each one is there for a live demo of one or two actions,
  // so every action can be shown at least once without using up the cases the Postman tests rely on.
  // See docs/EVALUATION_GUIDE.md for who demonstrates what.
  //  - S19, S20, S21: a Pending slot-change request each, to APPROVE (S19), REJECT (S20) and WITHDRAW as the student
  //    (S21) (req 41-48); S19 and S20 also have a Pending mandatory-course removal request, to APPROVE / REJECT (req 69).
  { key: "S19", studentId: "52-11919", fullName: "Youssef Hamdy", major: "CS", sem: 7, gpa: 2.7, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A9", active: true, fails: { "CSEN 503": "FA" }, status: "Change Request Pending" },
  { key: "S20", studentId: "51-12020", fullName: "Nourhan Adel", major: "DMET", sem: 7, gpa: 2.6, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A9", active: true, fails: { "DMET 501": "FA" }, status: "Change Request Pending" },
  { key: "S21", studentId: "52-12121", fullName: "Hoda Mansour", major: "CS", sem: 7, gpa: 3.0, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A9", active: true, fails: { "CSEN 503": "FA" }, status: "Change Request Pending" },
  //  - S22: approved extra hours awaiting her payment choice with an EMPTY wallet (insufficient: pay from the wallet is
  //    refused, then she defers or pays by card) (req 90-92). Farah Hesham (S6) is the SUFFICIENT wallet case.
  //  - S23: approved, chose Pay Now, and his card payment FAILED: he can retry (req 93).
  { key: "S22", studentId: "51-12222", fullName: "Mariam Sobhi", major: "DMET", sem: 7, gpa: 2.5, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A9", active: true, fails: { "CHEMP 102": "FA" }, status: "Awaiting Payment Choice" },
  { key: "S23", studentId: "51-12323", fullName: "Ahmed Fouad", major: "DMET", sem: 7, gpa: 2.4, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A9", active: true, fails: { "CHEMP 102": "FA" }, status: "Awaiting Payment Choice" },
  //  - S24: an active INCOMPLETE draft: CSEN 301 (failed, mandatory) and one more course have no slots yet, for assigning
  //    slots live (req 75-78): CSEN 301 tutorial 3 is FULL and tutorial 2 has its LAST seat (section 8).
  { key: "S24", studentId: "54-12424", fullName: "Salma Hany", major: "CS", sem: 5, gpa: 2.9, standing: "Good Academic Standing", reason: "More Than Two Failed Courses", advisor: "A9", active: true, fails: { "CSEN 301": "F>F" }, status: "Draft" },
  //  - S25, S26: one remaining failed course each (CSEN 603) and a SUBMITTED graduation plan that passes today's rules
  //    (built when seeding, see buildDemoPlans), to ACCEPT (S25) and REJECT (S26) (req 113). S25 also has a Pending
  //    exit-exam request (approve or reject it, req 109); S26's was Rejected.
  { key: "S25", studentId: "50-12525", fullName: "Omar Galal", major: "CS", sem: 9, gpa: 2.8, standing: "Good Academic Standing", reason: "Transfer", advisor: "A9", active: true, fails: { "CSEN 603": "F>F" }, status: "Not Started" },
  { key: "S26", studentId: "50-12626", fullName: "Rana Sami", major: "CS", sem: 9, gpa: 2.7, standing: "Good Academic Standing", reason: "Transfer", advisor: "A9", active: true, fails: { "CSEN 603": "F>F" }, status: "Not Started" },
  // ---- Sprint 3
  //  - S27: "Suggest a draft". No schedule yet, one unattended course (CSEN 301, so a mandatory course goes in first)
  //    and submitted preferences (a day off, no Saturdays, no last slot, group 2 first). Open a draft, press
  //    "Suggest a draft", then edit it. Used by the Postman folder "Suggest a draft" and nothing else.
  { key: "S27", studentId: "54-12727", fullName: "Hana Tarek", major: "CS", sem: 5, gpa: 3.0, standing: "Good Academic Standing", reason: "Unattended Courses", advisor: "A9", active: true, fails: { "CSEN 301": "FA" }, status: "Not Started" },
];

const studentEmail = (fullName) => testEmail(`${fullName.toLowerCase().replace(/\s+/g, ".")}@student.guc.edu.eg`);

const advising = {};
for (const s of ADVISING) {
  advising[s.key] = {
    _id: oid(),
    fullName: s.fullName,
    // a real inbox (REAL_EMAILS) when given, so its emails (OTP, probation warning) can be seen arriving
    gucEmail: s.email ? testEmail(s.email) : studentEmail(s.fullName),
    password: SEED_PASSWORD,
    role: "AdvisingStudent",
    isActive: s.active,
    studentId: s.studentId,
    faculty: "MET",
    major: s.major,
    currentSemester: s.sem,
    academicStanding: s.standing,
    gpa: s.gpa,
    completedHours: 0, // filled from the transcript below
    walletBalance: 0, // filled from the wallet ledger below
    assignedAdvisor: s.advisor ? ADVISORS[s.advisor]._id : null,
    advisorHistory: [],
    advisingReason: s.reason,
    consecutiveProbationSemesters: s.probationRun || 0,
  };
}
// req 14: Ahmed Samir was moved from Nour Hassan to Karim Fawzy; the history keeps both.
advising.S3.advisorHistory = [
  { advisor: ADVISORS.A1._id, assignedAt: at("2025-09-10"), unassignedAt: at("2026-02-01") },
  { advisor: ADVISORS.A2._id, assignedAt: at("2026-02-01") },
];
for (const s of ADVISING) {
  if (s.advisor && s.key !== "S3") {
    advising[s.key].advisorHistory = [{ advisor: ADVISORS[s.advisor]._id, assignedAt: at("2026-09-01") }];
  }
}

// Normal Students: [key, studentId, fullName, major, semester, group or null, active, email (optional)]
const NORMAL = [
  ["N01", "58-20101", "Ali Hassan", "CS", 1, 1, true],
  ["N02", "58-20102", "Hana Mostafa", "CS", 1, 1, true],
  ["N03", "58-20103", "Seif Ahmed", "CS", 1, 2, true],
  ["N04", "57-20104", "Malak Tarek", "CS", 3, 1, true],
  ["N05", "57-20105", "Ziad Khaled", "CS", 3, 1, true],
  ["N06", "57-20106", "Jana Walid", "CS", 3, 2, true], // moved from group 1 by a completed swap
  ["N07", "57-20107", "Adam Fady", "CS", 3, 2, true],
  ["N08", "57-20108", "Lina Sherif", "CS", 3, 1, true], // moved from group 2 by the same swap
  ["N09", "57-20109", "Yara Nabil", "DMET", 3, 3, true],
  ["N10", "57-20110", "Hamza Samy", "DMET", 3, 3, true],
  ["N11", "56-20111", "Rana Amr", "CS", 5, 1, true],
  ["N12", "56-20112", "Mostafa Gamal", "CS", 5, 1, true],
  ["N13", "56-20113", "Habiba Essam", "CS", 5, 2, true],
  ["N14", "56-20114", "Karim Ashraf", "DMET", 5, 3, true],
  ["N15", "56-20115", "Nour Ehab", "DMET", 5, 3, true],
  ["N16", "58-20116", "Omar Hatem", "CS", 1, null, true], // no schedule yet ("Schedule Not Assigned")
  ["N17", "57-20117", "Salma Fathy", "CS", 3, 2, false], // deactivated account (req 10)
  ["N18", "56-20118", "Ahmed Waleed", "CS", 5, 2, true],
  // Sprint 2 evaluation: two more Open swap requests in semester 1 (section 5), so completing one (req 37) and
  // withdrawing the other (req 39) can both be shown. Seif Ahmed (N03, group 2) has their courses and can complete them.
  ["N19", "58-20119", "Mohamed Saad", "CS", 1, 1, true],
  ["N20", "58-20120", "Farida Nasser", "CS", 1, 1, true],
];

const normal = {};
for (const [key, studentId, fullName, major, sem, group, active, email] of NORMAL) {
  normal[key] = {
    _id: oid(),
    fullName,
    gucEmail: email ? testEmail(email) : studentEmail(fullName),
    password: SEED_PASSWORD,
    role: "NormalStudent",
    isActive: active,
    studentId,
    faculty: "MET",
    major,
    currentSemester: sem,
    academicStanding: "Good Academic Standing",
    gpa: 1.3 + (Number(key.slice(1)) % 7) * 0.25,
    completedHours: 0,
    walletBalance: 0,
    group, // not a User field; used below to place the student
  };
}

// =============================================================================
// 3. Academic terms (req 16-17) — today is early Winter 2026
// =============================================================================
const term = (year, season, dates) => ({ _id: oid(), year, season, ...dates });
const TERMS = {
  W25: term(2025, "Winter", { termStart: at("2025-09-13"), termEnd: at("2026-01-31"), teachingStart: at("2025-09-20"), teachingEnd: at("2025-12-31"), advisingDeadline: at("2025-10-15"), normalSwapDeadline: at("2025-10-20") }),
  S26: term(2026, "Spring", { termStart: at("2026-02-07"), termEnd: at("2026-06-20"), teachingStart: at("2026-02-14"), teachingEnd: at("2026-05-28"), advisingDeadline: at("2026-02-26"), normalSwapDeadline: at("2026-03-03") }),
  U26: term(2026, "Summer", { termStart: at("2026-07-04"), termEnd: at("2026-08-29"), teachingStart: at("2026-07-11"), teachingEnd: at("2026-08-20"), advisingDeadline: at("2026-07-09"), normalSwapDeadline: at("2026-07-14") }),
  // Current term. Both deadlines are set to 20 Dec on purpose: later than a real term would use, so
  // deadline-gated actions (req 35-40, 57) still work during the Sprint 1 (mid-Oct), Sprint 2 (late Nov)
  // and Sprint 3 (mid-Dec) evaluations. To demo "blocked after the deadline", move it into the past with req 17.
  W26: term(2026, "Winter", { termStart: at("2026-09-12"), termEnd: at("2027-01-30"), teachingStart: at("2026-09-19"), teachingEnd: at("2026-12-31"), advisingDeadline: at("2026-12-20"), normalSwapDeadline: at("2026-12-20") }),
  // Future terms: no offerings yet (Spring 2027 is the target for req 24 duplication tests).
  S27: term(2027, "Spring", { termStart: at("2027-02-06"), termEnd: at("2027-06-19"), teachingStart: at("2027-02-13"), teachingEnd: at("2027-05-27"), advisingDeadline: at("2027-02-25"), normalSwapDeadline: at("2027-03-02") }),
  U27: term(2027, "Summer", { termStart: at("2027-07-03"), termEnd: at("2027-08-28"), teachingStart: at("2027-07-10"), teachingEnd: at("2027-08-19"), advisingDeadline: at("2027-07-08"), normalSwapDeadline: at("2027-07-13") }),
  W27: term(2027, "Winter", { termStart: at("2027-09-11"), termEnd: at("2028-01-29"), teachingStart: at("2027-09-18"), teachingEnd: at("2027-12-30"), advisingDeadline: at("2027-10-14"), normalSwapDeadline: at("2027-10-19") }),
};

// =============================================================================
// 4. Course offerings with slots (req 22-27)
// =============================================================================
// The week is 6 days x 5 GUC slots = 30 "cells". Every course of one semester
// gets its lecture in its own cell and each study group's tutorials/labs in
// different cells, so a standard schedule group never clashes. Each lecture is
// offered twice (group 1 and group 2) so advising schedules can avoid clashes.
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const PERIODS = [["08:15", "09:45"], ["10:00", "11:30"], ["11:45", "13:15"], ["13:45", "15:15"], ["15:45", "17:15"]];
const CELLS = DAYS.length * PERIODS.length;
const STUDY_GROUPS = 3;
const ELECTIVE_GROUPS = 3;
// Where each semester's block starts in the 30-cell week. Electives start at cell 11 so they sit
// beside the semester-9 block (cells 3-10) — final-year students take both.
const cohortBase = (key) => (key === "E" ? 11 : (key * 7) % 30);
const CAPACITY = { Lecture: 120, Tutorial: 25, Lab: 20 };
// One lecturer and one TA per offering in a term (see spreadRoomsAndInstructors), so nobody teaches two sessions at
// once. A lecturer teaches the offering's lectures, its TA the tutorials and labs (Sprint 3, User.teachingRole).
const INSTRUCTORS = [
  "Dr. Amr Talaat", "Dr. Heba Farouk", "Dr. Sherif Nabil", "Dr. Dina Mahmoud", "Dr. Wael Hany", "Dr. Yasmine Adel",
  "Dr. Ayman Zaki", "Dr. Reem Samir", "Dr. Karim Lotfy", "Dr. Nadia Fathy", "Dr. Omar Shawky", "Dr. Rania Helmy",
  "Dr. Tamer Ghoneim", "Dr. Laila Abdelaziz", "Dr. Hesham Ragab", "Dr. Mai Elsayed", "Dr. Bassem Kamal", "Dr. Nourhan Saad",
  "Dr. Ihab Mansour", "Dr. Salma Wahba", "Dr. Khaled Eid", "Dr. Ghada Rashad", "Dr. Mostafa Hegazy", "Dr. Hala Nasser",
  "Dr. Yehia Badr", "Dr. Marwa Taha", "Dr. Sameh Fouad", "Dr. Dalia Emam", "Dr. Ashraf Galal", "Dr. Engy Morsy",
  "Dr. Fady Boutros", "Dr. Shereen Osman", "Dr. Hatem Sabry", "Dr. Inas Zaher", "Dr. Magdy Saleh", "Dr. Noha Ibrahim",
  "Dr. Wessam Adly", "Dr. Rasha Kandil", "Dr. Adel Barakat", "Dr. Sahar Gamal", "Dr. Ramy Hafez", "Dr. Lobna Farid",
  "Dr. Ehab Shalaby", "Dr. Mona Ezzat", "Dr. Hany Selim", "Dr. Amira Lashin", "Dr. Ziad Hamdy", "Dr. Doaa Abbas",
  "Dr. Maged Wahid", "Dr. Yara Sobhy", "Dr. Tarek Nour", "Dr. Heba Kassem", "Dr. Moataz Saber", "Dr. Basma Rizk",
  "Dr. Galal Youssef", "Dr. Sally Naguib", "Dr. Hazem Tawfik", "Dr. Nermeen Atef", "Dr. Waleed Fikry", "Dr. Iman Sherif",
];
// The teaching assistants: TEACHING_ASSISTANTS[i] teaches the tutorials and labs of the offering INSTRUCTORS[i] lectures.
const TEACHING_ASSISTANTS = [
  "Eng. Ali Mostafa", "Eng. Nada Sherif", "Eng. Hossam Fathi", "Eng. Menna Adel", "Eng. Ahmed Kamal", "Eng. Sara Nabil",
  "Eng. Mahmoud Fawzi", "Eng. Habiba Tarek", "Eng. Youssef Ragab", "Eng. Farida Hassan", "Eng. Abdelrahman Saeed", "Eng. Malak Ashraf",
  "Eng. Kareem Wagdy", "Eng. Jana Hesham", "Eng. Seif Elnaggar", "Eng. Nour Khalil", "Eng. Mohamed Zaher", "Eng. Rawan Emad",
  "Eng. Omar Bakr", "Eng. Hana Samy", "Eng. Ziad Elsherif", "Eng. Laila Hamed", "Eng. Mostafa Anwar", "Eng. Salma Fekry",
  "Eng. Hassan Elkady", "Eng. Yasmin Talaat", "Eng. Adham Mounir", "Eng. Mariam Gaber", "Eng. Tarek Hosny", "Eng. Rana Elsayed",
  "Eng. Amr Sobhy", "Eng. Dina Fouad", "Eng. Khaled Mamdouh", "Eng. Aya Ramadan", "Eng. Moaz Hegazi", "Eng. Lina Zaki",
  "Eng. Hazem Abdallah", "Eng. Shahd Magdy", "Eng. Marwan Ezz", "Eng. Nadine Atef", "Eng. Islam Galal", "Eng. Reem Fahmy",
  "Eng. Belal Osama", "Eng. Toka Emam", "Eng. Hamza Lotfy", "Eng. Alia Mansour", "Eng. Fares Nasr", "Eng. Heba Sami",
  "Eng. Yehia Gomaa", "Eng. Mira Wahba", "Eng. Karim Eid", "Eng. Engy Saleh", "Eng. Sherif Darwish", "Eng. Nesma Badr",
  "Eng. Mazen Helmy", "Eng. Sondos Kamel", "Eng. Ayman Sharaf", "Eng. Rahma Shawky", "Eng. Wael Barakat", "Eng. Doaa Tawfik",
];
// Rooms in buildings C1-C7 and D1-D7: lecture halls, tutorial rooms and labs. Each 90-minute period hands its
// sessions different rooms, so no room is double-booked (see spreadRoomsAndInstructors).
const BUILDINGS = [1, 2, 3, 4, 5, 6, 7].flatMap((n) => [`C${n}`, `D${n}`]);
const ROOMS = {
  Lecture: BUILDINGS.flatMap((b) => [`${b}.001`, `${b}.002`]),
  Tutorial: BUILDINGS.flatMap((b) => [201, 202, 203, 204, 205, 206].map((n) => `${b}.${n}`)),
  Lab: BUILDINGS.flatMap((b) => [301, 302, 303].map((n) => `${b}.${n} (Lab)`)),
};

const wrap = (cell) => ((cell % CELLS) + CELLS) % CELLS;
const cellTime = (cell) => {
  const c = wrap(cell);
  const [startTime, endTime] = PERIODS[c % PERIODS.length];
  return { day: DAYS[Math.floor(c / PERIODS.length)], startTime, endTime };
};
const cellOf = (slot) => DAYS.indexOf(slot.day) * PERIODS.length + PERIODS.findIndex((p) => p[0] === slot.startTime);

const offerings = {}; // termKey -> courseCode -> offering doc

// Tutorial/lab groups 1-3 belong to lecture group 1 and groups 4-6 to lecture group 2: a lecture group is the
// set of tutorials that attend its lectures together. Groups 1, 2 and 4, 5 are CS study groups; 3 and 6 DMET.
const LECTURE_OF = (group) => (group <= 3 ? 1 : 2);

// A course two majors take in different semesters (DMET 502, Computer Graphics: DMET in semester 5, CS in
// semester 7) is left out of the semester blocks and placed afterwards in times that are free for every study
// group that takes it: CS 7 groups 1, 2, 4, 5 and DMET 5 groups 3 and 6.
const SHARED_COURSES = {
  "DMET 502": [
    { major: "CS", semester: 7, groups: [1, 2, 4, 5] },
    { major: "DMET", semester: 5, groups: [3, 6] },
  ],
};

const newSlot = (type, groupNumber, cell, lectureGroup) => {
  const link = lectureGroup ? { lectureGroup } : {};
  return { _id: oid(), type, groupNumber, ...link, ...cellTime(cell), room: "", maxCapacity: CAPACITY[type], assignedCount: 0, remainingCapacity: CAPACITY[type] };
};

function buildOfferings(termKey, season) {
  offerings[termKey] = {};
  const cohorts = new Map(); // semester or "E" -> courses
  for (const c of Object.values(courses).filter((x) => x.offeringSeason.includes(season) && !SHARED_COURSES[x.courseCode])) {
    const key = c.courseType === "Elective" ? "E" : c.recommendedSemester;
    if (!cohorts.has(key)) cohorts.set(key, []);
    cohorts.get(key).push(c);
  }
  for (const [key, list] of cohorts) {
    list.sort((a, b) => a.courseCode.localeCompare(b.courseCode));
    const groups = key === "E" ? ELECTIVE_GROUPS : STUDY_GROUPS;
    const base = cohortBase(key);
    // A course with several weekly sessions (MATH 103's 2 lecture + 2 tutorial sessions, from its
    // 4+4 declared hours) appears more than once here — once per session — so it gets that many
    // distinct cells/slots below, instead of always exactly one regardless of its declared hours.
    const lectureCourses = list.flatMap((c) => Array(sessionsFor(c.hours[0])).fill(c));
    const items = []; // tutorials and labs, shared out between the study groups
    for (const c of list) {
      for (let n = 0; n < sessionsFor(c.hours[1]); n += 1) items.push({ code: c.courseCode, type: "Tutorial" });
      for (let n = 0; n < sessionsFor(c.hours[2]); n += 1) items.push({ code: c.courseCode, type: "Lab" });
    }
    if (lectureCourses.length + items.length > CELLS) throw new Error(`Too many slots for cohort ${key}`);

    const slotsByCode = new Map(list.map((c) => [c.courseCode, []]));
    // Courses without lectures (English, German, lab-only) have no lecture group for their tutorials to belong to.
    const hasLectures = (code) => lectureCourses.some((c) => c.courseCode === code);
    const addSlot = (code, type, groupNumber, cell) =>
      slotsByCode.get(code).push(newSlot(type, groupNumber, cell, type !== "Lecture" && hasLectures(code) ? LECTURE_OF(groupNumber) : null));
    lectureCourses.forEach((c, j) => {
      addSlot(c.courseCode, "Lecture", 1, base + j);
      addSlot(c.courseCode, "Lecture", 2, base + j + 15);
    });
    // Groups 1-3 sit right after lecture group 1's lectures; groups 4-6 copy that layout half a week later,
    // right after lecture group 2's lectures, so each lecture group's tutorials fit around its own lectures.
    for (let g = 1; g <= groups; g += 1) {
      items.forEach((item, m) => {
        const cell = base + lectureCourses.length + ((m + g - 1) % items.length);
        addSlot(item.code, item.type, g, cell);
        addSlot(item.code, item.type, g + groups, cell + 15);
      });
    }

    list.forEach((c, i) => {
      offerings[termKey][c.courseCode] = {
        _id: oid(),
        course: c._id,
        academicTerm: TERMS[termKey]._id,
        instructors: [INSTRUCTORS[(i + (key === "E" ? 3 : key)) % INSTRUCTORS.length]],
        eligibleGroups: c.facultyMajor.map((major) => ({ major, semester: c.recommendedSemester })),
        publicationStatus: "Published",
        // Both lecture groups are shared by every eligible group (CS and DMET attend the same lectures).
        slots: slotsByCode.get(c.courseCode).map((slot) =>
          slot.type === "Lecture" ? Object.assign(slot, { eligibleGroups: c.facultyMajor.map((major) => ({ major, semester: c.recommendedSemester })) }) : slot
        ),
        code: c.courseCode, // helper only, removed before insert
      };
    });
  }

  for (const [code, takers] of Object.entries(SHARED_COURSES)) {
    const c = Object.values(courses).find((x) => x.courseCode === code);
    if (!c || !c.offeringSeason.includes(season)) continue;
    const forWhom = takers.map(({ major, semester }) => ({ major, semester }));
    // The cells each study group that takes it already uses: its lecture group's lectures and its own tutorials/labs.
    const busy = new Map(); // group -> Set of cells
    for (const { major, semester, groups } of takers) {
      const others = coursesFor(major, semester).filter((x) => x.courseCode !== code && offerings[termKey][x.courseCode]);
      for (const g of groups) {
        const cells = busy.get(g) || new Set();
        for (const x of others) {
          offerings[termKey][x.courseCode].slots
            .filter((s) => (s.type === "Lecture" ? s.groupNumber === LECTURE_OF(g) : s.groupNumber === g))
            .forEach((s) => cells.add(cellOf(s)));
        }
        busy.set(g, cells);
      }
    }
    const allGroups = [...busy.keys()].sort((a, b) => a - b);
    const freeCells = (taken, count) => {
      const found = [];
      for (let cell = 0; cell < CELLS && found.length < count; cell += 1) if (!taken.has(cell)) found.push(cell);
      if (found.length < count) throw new Error(`No free time for ${code}; adjust SHARED_COURSES in seed.js`);
      return found;
    };
    const slots = [];
    const lectureCells = {};
    for (const lecture of [1, 2]) {
      // A lecture must be free for every study group attending it.
      const taken = new Set(allGroups.filter((g) => LECTURE_OF(g) === lecture).flatMap((g) => [...busy.get(g)]));
      lectureCells[lecture] = freeCells(taken, sessionsFor(c.hours[0]));
      lectureCells[lecture].forEach((cell) => slots.push(Object.assign(newSlot("Lecture", lecture, cell, null), { eligibleGroups: forWhom })));
    }
    for (const g of allGroups) {
      const taken = new Set([...busy.get(g), ...lectureCells[LECTURE_OF(g)]]);
      const need = [
        ...Array(sessionsFor(c.hours[1])).fill("Tutorial"),
        ...Array(sessionsFor(c.hours[2])).fill("Lab"),
      ];
      freeCells(taken, need.length).forEach((cell, k) => slots.push(newSlot(need[k], g, cell, LECTURE_OF(g))));
    }
    offerings[termKey][code] = {
      _id: oid(),
      course: c._id,
      academicTerm: TERMS[termKey]._id,
      instructors: [INSTRUCTORS[0]],
      eligibleGroups: forWhom,
      publicationStatus: "Published",
      slots,
      code, // helper only, removed before insert
    };
  }
}

// Gives every offering of a term its own lecturer (if it has lectures) and TA (if it has tutorials or labs), and every
// session a room nobody else uses at that time,
// so the term has no room or instructor clashes (and copying it into an empty term, req 24, reports none).
function spreadRoomsAndInstructors(termKey) {
  const list = Object.values(offerings[termKey]).sort((a, b) => a.code.localeCompare(b.code));
  if (list.length > INSTRUCTORS.length) throw new Error(`Add instructors: ${termKey} has ${list.length} offerings`);
  list.forEach((o, i) => {
    const has = (types) => o.slots.some((slot) => types.includes(slot.type));
    o.instructors = [has(["Lecture"]) ? INSTRUCTORS[i] : null, has(["Tutorial", "Lab"]) ? TEACHING_ASSISTANTS[i] : null].filter(Boolean);
  });
  const used = new Map(); // "type@cell" -> rooms handed out so far
  for (const o of list) {
    for (const slot of o.slots) {
      const key = `${slot.type}@${cellOf(slot)}`;
      const n = used.get(key) || 0;
      const pool = ROOMS[slot.type];
      if (n >= pool.length) throw new Error(`Not enough ${slot.type} rooms for ${termKey} at ${slot.day} ${slot.startTime}`);
      slot.room = pool[(cellOf(slot) * 7 + n) % pool.length];
      used.set(key, n + 1);
    }
  }
}

// Exam timetabling: the university's real exam rooms, with the seats each has for an exam (3,250 in all). Teaching
// rooms above stay plain text on slots; only these are Room documents. H21 is inactive, so ?active=false shows one.
const hallRange = (from, to, building) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ code: `H${from + i}`, building, capacity: 100 }));
const EXAM_ROOMS = [
  ...[1, 2, 3].map((n) => ({ code: `Exam Hall ${n}`, building: "Exam Hall building", capacity: 200 })),
  { code: "C7.01", building: "C", capacity: 150 },
  { code: "C7.02", building: "C", capacity: 150 },
  { code: "D1.001", building: "D", capacity: 100 },
  { code: "D1.002", building: "D", capacity: 150 },
  { code: "D1.003", building: "D", capacity: 100 },
  ...hallRange(1, 7, "B"),
  ...hallRange(8, 15, "C"),
  ...hallRange(16, 19, "D"),
  ...hallRange(20, 20, "N"),
  { code: "H21", building: "N", capacity: 100, isActive: false },
];

// Exam timetabling: Winter 2026's two exam periods, inserted as Draft with the default sessions: four 2-hour midterm
// sessions a day; the finals' two 3-hour sessions between two second-chance midterm sessions. Fridays are never exam
// days. Their exams (one per published offering) are added in seed() below, then buildExamScenario() generates both.
const EXAM_PERIODS = [
  { _id: oid(), academicTerm: TERMS.W26._id, kind: "Midterm", startDate: at("2026-11-07"), endDate: at("2026-11-19"),
    excludedDates: [], sessions: defaultSessions("Winter", "Midterm"), maxExamsPerDay: 2, status: "Draft" },
  { _id: oid(), academicTerm: TERMS.W26._id, kind: "Final", startDate: at("2027-01-16"), endDate: at("2027-01-28"),
    excludedDates: [{ date: at("2027-01-25"), label: "25 January Revolution Day" }], sessions: defaultSessions("Winter", "Final"),
    maxExamsPerDay: 2, status: "Draft" },
];

buildOfferings("S26", "Spring");
buildOfferings("W26", "Winter");
spreadRoomsAndInstructors("S26");
spreadRoomsAndInstructors("W26");

// Sprint 3: an Instructor account for every lecturer and TA name the offerings use, so each can log in and see their
// schedule, tutorial groups and students (services/InstructorService.js matches the account to offerings by name).
// "Dr. Amr Talaat" -> amr.talaat.test@guc.edu.eg (Lecturer), "Eng. Ali Mostafa" -> ali.mostafa.test@guc.edu.eg (TA),
// password usms1234. The last names of each list teach nothing yet, which shows an instructor with an empty schedule.
const instructorEmail = (name) => `${name.replace(/^(Dr|Eng)\.\s+/, "").toLowerCase().replace(/\s+/g, ".")}@guc.edu.eg`;
const INSTRUCTOR_ACCOUNTS = [
  ...INSTRUCTORS.map((name) => staff(name, instructorEmail(name), "Instructor", { teachingRole: "Lecturer" })),
  ...TEACHING_ASSISTANTS.map((name) => staff(name, instructorEmail(name), "Instructor", { teachingRole: "TA" })),
];
// req 27: one unpublished Winter 2026 offering (can't be scheduled until published).
offerings.W26["CSEN 915"].publicationStatus = "Unpublished";

const W26 = offerings.W26;
const slotOf = (offering, type, groupNumber) => {
  const slot = offering.slots.find((s) => s.type === type && s.groupNumber === groupNumber);
  if (!slot) throw new Error(`${offering.code} has no ${type} group ${groupNumber}`);
  return slot;
};
const ref = (slot) => ({ slotId: slot._id, type: slot.type });

// The slots a study group takes in one course: its own tutorial and lab + the lecture group they belong to
// (group 1, except a split course's other part, e.g. DMET 502's DMET tutorial 3 belongs to lecture group 2).
function groupSlots(offering, group) {
  const own = offering.slots.filter((s) => s.type !== "Lecture" && s.groupNumber === group);
  const lecture = own.find((s) => s.lectureGroup != null)?.lectureGroup ?? 1;
  return offering.slots.filter((s) => (s.type === "Lecture" && s.groupNumber === lecture) || (s.type !== "Lecture" && s.groupNumber === group));
}

// Every way to take one offering: one lecture group x one tutorial/lab group.
function slotOptions(offering) {
  if (offering.publicationStatus !== "Published") throw new Error(`${offering.code} is not published`);
  const lectures = offering.slots.filter((s) => s.type === "Lecture");
  // One option per lecture GROUP, bundling all of that group's weekly sessions together (a
  // student in lecture group 1 attends every one of group 1's sessions, not just one of them) —
  // same idea as groupOptions just below, for the tutorial/lab side.
  const lectureGroups = [...new Set(lectures.map((l) => l.groupNumber))];
  const groups = [...new Set(offering.slots.filter((s) => s.type !== "Lecture").map((s) => s.groupNumber))];
  const lectureOptions = lectureGroups.length ? lectureGroups.map((g) => lectures.filter((l) => l.groupNumber === g)) : [[]];
  const groupOptions = groups.length ? groups.map((g) => offering.slots.filter((s) => s.type !== "Lecture" && s.groupNumber === g)) : [[]];
  return lectureOptions.flatMap((lecture) => groupOptions.map((groupSet) => [...lecture, ...groupSet]));
}

// For advising schedules: choose slots for all offerings at once so no two slots share a day and time.
// Tries every combination (backtracking), so it finds a clash-free timetable whenever one exists.
function chooseClashFree(offeringList) {
  const options = offeringList.map(slotOptions);
  const chosen = [];
  const used = new Set();
  const place = (i) => {
    if (i === offeringList.length) return true;
    for (const option of options[i]) {
      const cells = option.map(cellOf);
      if (new Set(cells).size === cells.length && cells.every((c) => !used.has(c))) {
        cells.forEach((c) => used.add(c));
        chosen[i] = option;
        if (place(i + 1)) return true;
        cells.forEach((c) => used.delete(c));
      }
    }
    return false;
  };
  if (!place(0)) throw new Error(`No clash-free timetable for ${offeringList.map((o) => o.code).join(", ")}; adjust the seed's schedule lists`);
  return chosen;
}

// =============================================================================
// 5. Standard schedule templates + Normal Student schedules (req 28-39)
// =============================================================================
const TEMPLATE_GROUPS = [["CS", 1], ["CS", 2], ["DMET", 3]]; // [major, group number]
const templates = {}; // `${major}-${sem}-${group}` -> template

for (const sem of [1, 3, 5]) {
  for (const [major, group] of TEMPLATE_GROUPS) {
    templates[`${major}-${sem}-${group}`] = {
      _id: oid(),
      academicTerm: TERMS.W26._id,
      major,
      semester: sem,
      groupNumber: group,
      courses: coursesFor(major, sem).map((c) => {
        const offering = W26[c.courseCode];
        return { course: c._id, offering: offering._id, slots: groupSlots(offering, group).map(ref) };
      }),
    };
  }
}
const courseCodeSet = (template) =>
  template.courses.map((tc) => Object.values(courses).find((c) => c._id.equals(tc.course)).courseCode).sort();

const normalSchedules = {};
for (const n of Object.values(normal)) {
  if (!n.group) continue;
  const template = templates[`${n.major}-${n.currentSemester}-${n.group}`];
  normalSchedules[n.gucEmail] = {
    _id: oid(),
    student: n._id,
    academicTerm: TERMS.W26._id,
    groupNumber: n.group,
    courses: template.courses.map((tc) => ({ course: tc.course, offering: tc.offering, slots: tc.slots.map((s) => ({ ...s })) })),
    status: "Schedule Assigned",
  };
}
const nSched = (key) => normalSchedules[normal[key].gucEmail];

const t3 = courseCodeSet(templates["CS-3-1"]);
const t5cs = courseCodeSet(templates["CS-5-1"]);
const swapRequests = [
  // Open: Malak (CS semester 3, group 1) wants group 2 or 3; group 2/3 students with the same courses can see it (req 36).
  { _id: oid(), requester: normal.N04._id, academicTerm: TERMS.W26._id, groupNumberAtSubmission: 1, courseCodeSet: t3, desiredGroupNumbers: [2, 3], status: "Open", createdAt: at("2026-09-25T10:00:00Z") },
  // Completed: Jana (was group 1) swapped with Lina (was group 2); their schedules already show the new groups.
  { _id: oid(), requester: normal.N06._id, academicTerm: TERMS.W26._id, groupNumberAtSubmission: 1, courseCodeSet: t3, desiredGroupNumbers: [2], status: "Completed", completedWith: normal.N08._id, completedGroupNumber: 2, createdAt: at("2026-09-21T09:00:00Z"), updatedAt: at("2026-09-23T12:30:00Z") },
  // Withdrawn by the requester.
  { _id: oid(), requester: normal.N11._id, academicTerm: TERMS.W26._id, groupNumberAtSubmission: 1, courseCodeSet: t5cs, desiredGroupNumbers: [2], status: "Withdrawn", createdAt: at("2026-09-22T08:00:00Z"), updatedAt: at("2026-09-24T08:00:00Z") },
  // Expired last term (shows in "my requests" history, req 38).
  { _id: oid(), requester: normal.N09._id, academicTerm: TERMS.S26._id, groupNumberAtSubmission: 3, courseCodeSet: t3, desiredGroupNumbers: [1], status: "Expired", createdAt: at("2026-02-20T08:00:00Z"), updatedAt: at("2026-03-04T00:00:00Z") },
];
// Sprint 2 evaluation: two Open requests in CS semester 1 (group 1), for completing one and withdrawing the other.
const t1 = courseCodeSet(templates["CS-1-1"]);
swapRequests.push(
  { _id: oid(), requester: normal.N19._id, academicTerm: TERMS.W26._id, groupNumberAtSubmission: 1, courseCodeSet: t1, desiredGroupNumbers: [2, 3], status: "Open", createdAt: at("2026-11-20T10:00:00Z") },
  { _id: oid(), requester: normal.N20._id, academicTerm: TERMS.W26._id, groupNumberAtSubmission: 1, courseCodeSet: t1, desiredGroupNumbers: [2], status: "Open", createdAt: at("2026-11-21T09:30:00Z") }
);
nSched("N19").status = "Swap Request Open";
nSched("N20").status = "Swap Request Open";
nSched("N04").status = "Swap Request Open";
nSched("N06").status = "Swap Completed";
nSched("N08").status = "Swap Completed";
nSched("N11").status = "Swap Withdrawn";

// =============================================================================
// 6. Transcripts (req 54-56, 61) — every semester before the current one
// =============================================================================
const GRADES = [["A+", 0.7], ["A", 1.0], ["A-", 1.3], ["B+", 1.7], ["B", 2.0], ["B-", 2.3], ["C+", 2.7], ["C", 3.0], ["C-", 3.3], ["D+", 3.7], ["D", 4.0]];
const transcriptEntries = [];

// notTaken: courses the student never took (not in the transcript at all), e.g. ones a transfer did not cover.
function addTranscript(student, sem, major, gpa, fails, notTaken = []) {
  const passed = new Set();
  const pool = GRADES.filter(([, v]) => Math.abs(v - gpa) <= 0.7);
  let i = 0;
  for (let k = 1; k < sem; k += 1) {
    // Current term is Winter 2026: semester sem-1 was Spring 2026, sem-2 Winter 2025, and so on.
    const t = sem - k;
    const season = t % 2 === 1 ? "Spring" : "Winter";
    const academicYear = 2025 - Math.floor((t - 1) / 2);
    for (const c of coursesFor(major, k)) {
      // A course whose prerequisites aren't passed yet can't have been taken: it stays "remaining".
      if (!c.prerequisites.every((p) => [...passed].some((code) => course(code)._id.equals(p)))) continue;
      if (notTaken.includes(c.courseCode)) continue;
      const outcome = fails[c.courseCode];
      const entry = (s, grade, ok) => transcriptEntries.push({ _id: oid(), student: student._id, course: c._id, academicYear, season: s, grade, passed: ok });
      if (!outcome) {
        const [grade] = pool[i % pool.length];
        i += 1;
        entry(season, grade, true);
        passed.add(c.courseCode);
      } else if (outcome === "FA") {
        entry(season, "FA", false);
      } else {
        // "F>D" = failed, then D in the first makeup; "F>F>D" = second makeup; "F>S" = retaken and passed in Summer.
        entry(season, "F", false);
        const retakes = outcome.split(">").slice(1);
        if (retakes[0] === "S") {
          entry("Summer", "C", true);
          passed.add(c.courseCode);
        } else {
          retakes.forEach((grade, n) => {
            entry(n === 0 ? "First Makeup" : "Second Makeup", grade, grade !== "F");
            if (grade !== "F") passed.add(c.courseCode);
          });
        }
      }
    }
  }
  student.completedHours = [...passed].reduce((sum, code) => sum + course(code).creditHours, 0);
  return passed;
}

for (const s of ADVISING) addTranscript(advising[s.key], s.sem, s.major, s.gpa, s.fails, s.notTaken);
for (const n of Object.values(normal)) addTranscript(n, n.currentSemester, n.major, n.gpa, {});

// =============================================================================
// 7. Advising schedules for Winter 2026 (req 62-82) — one per workflow status
// =============================================================================
// [code, isMandatory]. A course listed with noSlots: true is left without slots (incomplete draft).
const ADVISING_SCHEDULES = {
  S2: { status: "Draft", courses: [["MATH 301", true], ["CSEN 301", true], ["DMET 501", false], ["CSEN 501", false, { noSlots: true }]] },
  S3: { status: "Ready for Student Review", readyForReviewAt: "2026-09-26T11:00:00Z", courses: [["CSEN 503", true], ["CSEN 701", false], ["CSEN 703", false], ["CSEN 704", false], ["DMET 502", false]] },
  S4: { status: "Change Request Pending", readyForReviewAt: "2026-09-25T09:00:00Z", courses: [["MATH 301", false], ["CSEN 301", false], ["ELCT 301", false]] },
  S5: { status: "Pending Approval", readyForReviewAt: "2026-09-26T10:00:00Z", courses: [["MATH 501", true], ["CSEN 501", true], ["CSEN 701", false], ["CSEN 703", false], ["CSEN 704", false], ["CSEN 702", false]] },
  S6: { status: "Awaiting Payment Choice", readyForReviewAt: "2026-09-24T10:00:00Z", courses: [["DMET 702", false], ["DMET 706", false], ["CSEN 701", false], ["DMET 703", false], ["DMET 704", false], ["DMET 901", false]] },
  // CSEN 913 is the extra-hours course; it is active because the charge was deferred (req 92).
  S7: { status: "Deferred to Next Installment", readyForReviewAt: "2026-09-21T10:00:00Z", studentConfirmedAt: "2026-09-22T10:00:00Z", courses: [["CSEN 703", true], ["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 911", false], ["CSEN 912", false], ["CSEN 913", false]] },
  // CSEN 701 is the paid extra-hours course (req 91).
  S8: { status: "Ready to Process", readyForReviewAt: "2026-09-20T10:00:00Z", studentConfirmedAt: "2026-09-21T10:00:00Z", courses: [["CSEN 701", true], ["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 914", false], ["DMET 911", false]] },
  S9: { status: "Processed", readyForReviewAt: "2026-09-20T10:00:00Z", studentConfirmedAt: "2026-09-21T10:00:00Z", processedAt: "2026-09-24T13:00:00Z", courses: [["DMET 901", false], ["DMET 904", false], ["DMET 902", false], ["DMET 912", false], ["DMET 913", false], ["CSEN 913", false]] },
  // No readyForReviewAt: reopening clears it (req 82), so the reopened version must be marked Ready again before it
  // can be processed (req 81).
  S10: { status: "Reopened", version: 1, processedAt: "2026-09-20T12:00:00Z", courses: [["MATH 301", false], ["PHYST 301", false], ["PHYSP 301", false], ["ELCT 301", false], ["CSEN 301", false], ["DE 202", true], ["RPW 401", false]] },
  // req 60: two core courses each, so the bachelor project fits; no project yet (the Advisor adds it).
  S12: { status: "Draft", courses: [["CSEN 901", false], ["CSEN 903", false]] },
  S13: { status: "Draft", courses: [["CSEN 701", false], ["CSEN 703", false]] },
  // req 83: 24 h each, exactly the semester-9 allowance.
  S14: { status: "Draft", courses: [["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 911", false], ["CSEN 912", false], ["CSEN 913", false]] },
  S15: { status: "Draft", courses: [["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 911", false], ["CSEN 912", false], ["CSEN 913", false]] },
  // req 87: the same 24 h, waiting for the Coordinator's decision on their extra-hours request.
  S16: { status: "Pending Approval", courses: [["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 911", false], ["CSEN 912", false], ["CSEN 913", false]] },
  S17: { status: "Pending Approval", courses: [["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 911", false], ["CSEN 912", false], ["CSEN 913", false]] },
  // req 81: the semester-9 courses plus PHYSP 301, covered by deferred extra hours (24 + 2 = 26 h). After the deferral
  // the course was added and the schedule marked Ready again, so he has reviewed it; its workflow status still reads
  // "Deferred to Next Installment" (derived from the deferred request).
  S18: { status: "Ready for Student Review", readyForReviewAt: "2026-09-25T10:00:00Z", courses: [["PHYSP 301", true], ["CSEN 901", false], ["CSEN 903", false], ["DMET 901", false], ["CSEN 911", false], ["CSEN 912", false], ["CSEN 913", false]] },
  // ---- Sprint 2 evaluation demo schedules (see the students above).
  // S19, S21 like Ahmed Samir's (S3), S20 with her unattended DMET 501: reviewed, each with a Pending slot change.
  S19: { status: "Change Request Pending", readyForReviewAt: "2026-11-18T10:00:00Z", courses: [["CSEN 503", true], ["CSEN 701", false], ["CSEN 703", false], ["CSEN 704", false], ["DMET 502", false]] },
  S20: { status: "Change Request Pending", readyForReviewAt: "2026-11-18T11:00:00Z", courses: [["DMET 501", true], ["DMET 702", false], ["DMET 706", false], ["DMET 703", false], ["DMET 704", false]] },
  S21: { status: "Change Request Pending", readyForReviewAt: "2026-11-19T09:00:00Z", courses: [["CSEN 503", true], ["CSEN 701", false], ["CSEN 703", false], ["CSEN 704", false], ["DMET 502", false]] },
  // S22, S23 like Farah Hesham's (S6): reviewed, the extra-hours course (CHEMP 102) is added once paid or deferred.
  S22: { status: "Awaiting Payment Choice", readyForReviewAt: "2026-11-15T10:00:00Z", courses: [["DMET 702", false], ["DMET 706", false], ["CSEN 701", false], ["DMET 703", false], ["DMET 704", false], ["DMET 901", false]] },
  S23: { status: "Awaiting Payment Choice", readyForReviewAt: "2026-11-15T11:00:00Z", courses: [["DMET 702", false], ["DMET 706", false], ["CSEN 701", false], ["DMET 703", false], ["DMET 704", false], ["DMET 901", false]] },
  // S24: incomplete — CSEN 301 and MATH 501 have no slots yet. Once both are assigned the draft is complete and valid,
  // so it can also be marked Ready (req 80). With CSEN 301 lecture 1, MATH 501 tutorial 1 clashes with it.
  S24: { status: "Draft", courses: [["CSEN 301", true, { noSlots: true }], ["MATH 501", false, { noSlots: true }]] },
};

const advisingSchedules = {};
for (const [key, plan] of Object.entries(ADVISING_SCHEDULES)) {
  const withSlots = plan.courses.filter(([, , opts = {}]) => !opts.noSlots).map(([code]) => code);
  const picked = chooseClashFree(withSlots.map((code) => W26[code]));
  const slotsFor = (code) => picked[withSlots.indexOf(code)].map(ref);
  advisingSchedules[key] = {
    _id: oid(),
    student: advising[key]._id,
    academicTerm: TERMS.W26._id,
    status: plan.status,
    courses: plan.courses.map(([code, isMandatory, opts = {}]) => ({
      course: course(code)._id,
      offering: W26[code]._id,
      slots: opts.noSlots ? [] : slotsFor(code),
      isMandatory,
    })),
    bachelorProject: { included: false },
    readyForReviewAt: plan.readyForReviewAt ? at(plan.readyForReviewAt) : undefined,
    studentConfirmedAt: plan.studentConfirmedAt ? at(plan.studentConfirmedAt) : undefined,
    processedAt: plan.processedAt ? at(plan.processedAt) : undefined,
    version: plan.version || 0,
  };
}
const scheduleSlot = (key, code, type) => {
  const sc = advisingSchedules[key].courses.find((c) => c.course.equals(course(code)._id));
  const r = sc.slots.find((s) => s.type === type);
  return W26[code].slots.find((s) => s._id.equals(r.slotId));
};

// =============================================================================
// 8. Seat counts (req 22, 76-78, 48) — computed from every Winter 2026 schedule
// =============================================================================
const allScheduleRefs = [...Object.values(normalSchedules), ...Object.values(advisingSchedules)].flatMap((s) => s.courses.flatMap((c) => c.slots));
for (const offering of Object.values(W26)) {
  for (const slot of offering.slots) {
    slot.assignedCount = allScheduleRefs.filter((r) => r.slotId.equals(slot._id)).length;
  }
}
// One tutorial with exactly one seat left and one that is full, for "last seat" tests.
const lastSeat = slotOf(W26["CSEN 301"], "Tutorial", 2);
lastSeat.maxCapacity = lastSeat.assignedCount + 1;
const fullSlot = slotOf(W26["CSEN 301"], "Tutorial", 3);
fullSlot.maxCapacity = fullSlot.assignedCount;
for (const termOfferings of Object.values(offerings)) {
  for (const offering of Object.values(termOfferings)) {
    for (const slot of offering.slots) slot.remainingCapacity = slot.maxCapacity - slot.assignedCount;
  }
}

// =============================================================================
// 9. Requests, payments and history
// =============================================================================
const A = ADVISORS;
const S = advising;
const sched = advisingSchedules;

// --- Scheduling preferences (req 57-58); S1, S4, S6-S8, S10 submitted none (allowed).
const preferences = [
  { student: S.S2._id, preferredDays: ["Sunday", "Tuesday"], avoidedDays: ["Thursday"], preferredTimeRanges: [{ start: "10:00", end: "15:15" }], avoidedTimeRanges: [{ start: "08:15", end: "09:45" }], preferredGroups: [2], desiredDaysOff: 1, note: "I commute from 6th of October, so no first slots please.", updatedAt: at("2026-09-18T20:00:00Z") },
  { student: S.S3._id, preferredDays: ["Saturday", "Monday", "Wednesday"], avoidedDays: [], preferredTimeRanges: [], avoidedTimeRanges: [{ start: "15:45", end: "17:15" }], preferredGroups: [], desiredDaysOff: 2, note: "", updatedAt: at("2026-09-17T18:30:00Z") },
  { student: S.S5._id, preferredDays: [], avoidedDays: ["Saturday"], preferredTimeRanges: [{ start: "08:15", end: "13:15" }], avoidedTimeRanges: [], preferredGroups: [1], desiredDaysOff: 1, note: "I work part-time in the afternoons.", updatedAt: at("2026-09-19T09:15:00Z") },
  { student: S.S9._id, preferredDays: ["Sunday", "Monday", "Tuesday"], avoidedDays: [], preferredTimeRanges: [], avoidedTimeRanges: [], preferredGroups: [], desiredDaysOff: 2, note: "Bachelor thesis meetings on Wednesdays.", updatedAt: at("2026-09-15T12:00:00Z") },
  // S27: read by "Suggest a draft".
  { student: S.S27._id, preferredDays: ["Sunday", "Monday", "Wednesday"], avoidedDays: ["Saturday"], preferredTimeRanges: [], avoidedTimeRanges: [{ start: "15:45", end: "17:15" }], preferredGroups: [2, 1], desiredDaysOff: 1, note: "I train on Saturdays and late afternoons.", updatedAt: at("2026-11-20T18:00:00Z") },
].map((p) => ({ _id: oid(), academicTerm: TERMS.W26._id, createdAt: p.updatedAt, ...p }));

// --- Slot-change requests (req 40-48)
const s4Tutorial = scheduleSlot("S4", "CSEN 301", "Tutorial");
const s3Tutorial = scheduleSlot("S3", "CSEN 703", "Tutorial");
const s3OldTutorial = W26["CSEN 703"].slots.find((s) => s.type === "Tutorial" && s.groupNumber !== s3Tutorial.groupNumber);
const s3Lab = scheduleSlot("S3", "CSEN 704", "Lab");
const s10Lab = scheduleSlot("S10", "CSEN 301", "Lab");
const slotRef = (code, slot) => ({ offering: W26[code]._id, slotId: slot._id, type: slot.type });
const slotChangeRequests = [
  { student: S.S4._id, schedule: sched.S4._id, course: course("CSEN 301")._id, currentSlot: slotRef("CSEN 301", s4Tutorial), preferenceNote: "Could I move to another tutorial group? My current one clashes with my part-time job.", status: "Pending", createdAt: at("2026-09-27T14:00:00Z") },
  { student: S.S3._id, schedule: sched.S3._id, course: course("CSEN 703")._id, currentSlot: slotRef("CSEN 703", s3OldTutorial), preferenceNote: "Prefer a later tutorial.", status: "Approved", approvedReplacementSlot: slotRef("CSEN 703", s3Tutorial), responseNote: `Moved you to tutorial group ${s3Tutorial.groupNumber}.`, respondedBy: A.A2._id, respondedAt: at("2026-09-27T10:00:00Z"), createdAt: at("2026-09-26T16:00:00Z") },
  { student: S.S3._id, schedule: sched.S3._id, course: course("CSEN 704")._id, currentSlot: slotRef("CSEN 704", s3Lab), preferenceNote: "Any lab on Sunday?", status: "Rejected", responseNote: "No Sunday lab has free seats without a clash.", respondedBy: A.A2._id, respondedAt: at("2026-09-28T09:00:00Z"), createdAt: at("2026-09-27T08:00:00Z") },
  { student: S.S10._id, schedule: sched.S10._id, course: course("CSEN 301")._id, currentSlot: slotRef("CSEN 301", s10Lab), preferenceNote: "Earlier lab please.", status: "Withdrawn", createdAt: at("2026-09-17T09:00:00Z") },
].map((r) => ({ _id: oid(), updatedAt: r.respondedAt || r.createdAt, ...r }));

// --- Mandatory-course removal requests (req 64-69)
const removalRequests = [
  { student: S.S2._id, course: course("MATH 301")._id, requestedBy: A.A1._id, reason: "Incorrect mandatory designation: the student is eligible for a second makeup in MATH 301 (only two failed courses remain).", status: "Pending", createdAt: at("2026-09-24T11:00:00Z") },
  { student: S.S5._id, course: course("CSEN 501")._id, requestedBy: A.A3._id, reason: "Deferral: taking CSEN 501 with MATH 501 this term is a restricted pair.", status: "Rejected", responseNote: "Not a restricted pair; CSEN 501 stays mandatory.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-23T13:00:00Z"), createdAt: at("2026-09-22T10:00:00Z") },
  { student: S.S6._id, course: course("DMET 501")._id, requestedBy: A.A3._id, reason: "Incorrect mandatory designation: DMET 501 was unattended because of a documented medical leave; first makeup applies.", status: "Approved", responseNote: "Approved — removed from the mandatory list.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-21T15:00:00Z"), createdAt: at("2026-09-20T09:00:00Z") },
].map((r) => ({ _id: oid(), updatedAt: r.respondedAt || r.createdAt, ...r }));

// --- Extra hours (req 83-102), settlements and wallet ledger
const RATE = { Repeated: 1000, New: 800 };
const itemize = (items) => items.map(([code, costType]) => ({ course: course(code)._id, hours: course(code).creditHours, ratePerHour: RATE[costType], subtotal: course(code).creditHours * RATE[costType] }));
const asked = (items) => items.map(([code, costType]) => ({ course: course(code)._id, hours: course(code).creditHours, costType }));
const total = (items) => itemize(items).reduce((sum, i) => sum + i.subtotal, 0);
const checks = (allowance, totalHours, graduating) => [
  { rule: "Not on probation", passed: true, detail: "Probation students cannot receive extra hours." },
  { rule: "Total stays within 34 hours", passed: totalHours <= 34, detail: `${totalHours} hours requested in total.` },
  graduating
    ? { rule: "Graduating within one year: up to 34 hours", passed: totalHours <= 34, detail: "Accepted graduation plan." }
    : { rule: "Not graduating within one year: at most 3 hours above the allowance", passed: totalHours <= allowance + 3, detail: `Allowance ${allowance} hours.` },
];

const extraRequests = [];
const settlements = [];
const walletTx = [];
// req 83: a request belongs to the term it was made in (the latest term that had started by then) and, in
// Winter 2026, to the student's draft schedule of that term, as requests made through POST /api/extraHoursRequests.
const termOn = (date) => Object.values(TERMS).filter((t) => t.termStart <= date).sort((a, b) => b.termStart - a.termStart)[0];
const extra = (fields) => {
  const academicTerm = termOn(fields.createdAt);
  const schedule = Object.values(advisingSchedules).find((sc) => sc.student.equals(fields.student) && sc.academicTerm.equals(academicTerm._id));
  const r = { _id: oid(), updatedAt: fields.respondedAt || fields.createdAt, academicTerm: academicTerm._id, ...(schedule ? { schedule: schedule._id } : {}), ...fields };
  extraRequests.push(r);
  return r;
};
const settle = (fields) => {
  const s = { _id: oid(), updatedAt: fields.reversedAt || fields.createdAt, ...fields };
  settlements.push(s);
  return s;
};
const wallet = (student, type, amount, relatedSettlement, date) => {
  student.walletBalance += type === "Credit" ? amount : -amount;
  walletTx.push({ _id: oid(), student: student._id, type, amount, relatedSettlement, balanceAfter: student.walletBalance, date, createdAt: date, updatedAt: date });
};

// S18 — req 81: PHYSP 301 approved and deferred (hours active), so his schedule can be processed.
const s18Items = [["PHYSP 301", "Repeated"]];
const s18 = extra({ student: S.S18._id, requestedBy: A.A4._id, courses: asked(s18Items), eligibilityChecks: checks(24, 26, false), itemizedCost: itemize(s18Items), totalCost: total(s18Items), coordinatorDecision: "Approved", settlementOption: "Next Installment", settlementStatus: "Deferred to Next Installment", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-23T10:00:00Z"), scheduleStatusBefore: "Draft", createdAt: at("2026-09-22T12:00:00Z") });
settle({ request: s18._id, student: S.S18._id, method: "Deferred", amount: total(s18Items), deferredChargeReference: "DEF-2026-0063", installmentLabel: "Spring 2027 installment", status: "Deferred", createdAt: at("2026-09-24T10:00:00Z") });

// S16, S17 — req 87: Pending, made through req 83 from their Draft (so Rejected puts it back to Draft).
const pendingPhysp = [["PHYSP 301", "Repeated"]];
for (const key of ["S16", "S17"]) {
  extra({ student: S[key]._id, requestedBy: A.A5._id, courses: asked(pendingPhysp), eligibilityChecks: checks(24, 26, false), itemizedCost: itemize(pendingPhysp), totalCost: total(pendingPhysp), coordinatorDecision: "Pending", scheduleStatusBefore: "Draft", createdAt: at("2026-09-27T12:00:00Z") });
}

// S5 — Pending Coordinator decision (schedule "Pending Approval").
// scheduleStatusBefore: his schedule was Ready for Student Review when Mona asked; withdrawing the request (req 96) puts it back.
extra({ student: S.S5._id, requestedBy: A.A3._id, courses: asked([["EDPT 201", "Repeated"]]), eligibilityChecks: checks(28, 31, false), itemizedCost: [], coordinatorDecision: "Pending", scheduleStatusBefore: "Ready for Student Review", createdAt: at("2026-09-28T10:00:00Z") });

// S6 — Approved, waiting for the student to choose pay now / next installment.
const s6Items = [["CHEMP 102", "Repeated"]];
extra({ student: S.S6._id, requestedBy: A.A3._id, courses: asked(s6Items), eligibilityChecks: checks(28, 30, false), itemizedCost: itemize(s6Items), totalCost: total(s6Items), coordinatorDecision: "Approved", settlementStatus: "Awaiting Payment Choice", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-27T12:00:00Z"), createdAt: at("2026-09-25T10:00:00Z") });
// S6 — last term's request: paid by card, then refunded to the wallet (req 102), so S6 can test wallet payment (req 91).
const s6OldItems = [["DMET 704", "New"], ["CSEN 913", "New"]];
const s6Old = extra({ student: S.S6._id, requestedBy: A.A3._id, courses: asked(s6OldItems), eligibilityChecks: checks(28, 31, false), itemizedCost: itemize(s6OldItems), totalCost: total(s6OldItems), coordinatorDecision: "Approved", settlementOption: "Pay Now", settlementStatus: "Refunded", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-02-18T10:00:00Z"), createdAt: at("2026-02-15T10:00:00Z") });
const s6OldPaid = settle({ request: s6Old._id, student: S.S6._id, method: "Gateway", amount: total(s6OldItems), transactionReference: "TXN-2026-000731", status: "Refunded", reversedBy: COORDINATOR._id, reversedAt: at("2026-03-01T10:00:00Z"), createdAt: at("2026-02-19T14:00:00Z") });
wallet(S.S6, "Credit", total(s6OldItems), s6OldPaid._id, at("2026-03-01T10:00:00Z"));

// S7 — Approved and deferred to the next installment (hours active immediately, req 92).
const s7Items = [["CSEN 913", "New"]];
const s7 = extra({ student: S.S7._id, requestedBy: A.A4._id, courses: asked(s7Items), eligibilityChecks: checks(24, 28, true), itemizedCost: itemize(s7Items), totalCost: total(s7Items), coordinatorDecision: "Approved", settlementOption: "Next Installment", settlementStatus: "Deferred to Next Installment", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-24T09:00:00Z"), createdAt: at("2026-09-22T11:00:00Z") });
settle({ request: s7._id, student: S.S7._id, method: "Deferred", amount: total(s7Items), deferredChargeReference: "DEF-2026-0042", installmentLabel: "Spring 2027 installment", status: "Deferred", createdAt: at("2026-09-25T10:00:00Z") });

// S12 — req 60: CSEN 901 approved and deferred (active), so with the bachelor project only CSEN 903 still needs extra hours.
const s12Items = [["CSEN 901", "New"]];
const s12 = extra({ student: S.S12._id, requestedBy: A.A4._id, courses: asked(s12Items), eligibilityChecks: checks(34, 8, true), itemizedCost: itemize(s12Items), totalCost: total(s12Items), coordinatorDecision: "Approved", settlementOption: "Next Installment", settlementStatus: "Deferred to Next Installment", responseNote: "Approved with the bachelor project.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-26T09:00:00Z"), createdAt: at("2026-09-24T11:00:00Z") });
settle({ request: s12._id, student: S.S12._id, method: "Deferred", amount: total(s12Items), deferredChargeReference: "DEF-2026-0058", installmentLabel: "Spring 2027 installment", status: "Deferred", createdAt: at("2026-09-26T10:00:00Z") });

// S8 — Approved; gateway payment failed, then paid from the wallet (req 91, 93). Wallet money came from last term's refund.
const s8OldItems = [["CSEN 911", "New"], ["CSEN 701", "Repeated"]];
const s8Old = extra({ student: S.S8._id, requestedBy: A.A4._id, courses: asked(s8OldItems), eligibilityChecks: checks(24, 33, true), itemizedCost: itemize(s8OldItems), totalCost: total(s8OldItems), coordinatorDecision: "Approved", settlementOption: "Pay Now", settlementStatus: "Refunded", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-02-17T10:00:00Z"), createdAt: at("2026-02-14T10:00:00Z") });
const s8OldPaid = settle({ request: s8Old._id, student: S.S8._id, method: "Gateway", amount: total(s8OldItems), transactionReference: "TXN-2026-000655", status: "Refunded", reversedBy: ADMIN._id, reversedAt: at("2026-02-28T10:00:00Z"), createdAt: at("2026-02-18T16:00:00Z") });
wallet(S.S8, "Credit", total(s8OldItems), s8OldPaid._id, at("2026-02-28T10:00:00Z"));
const s8Items = [["CSEN 701", "Repeated"]];
const s8 = extra({ student: S.S8._id, requestedBy: A.A4._id, courses: asked(s8Items), eligibilityChecks: checks(24, 25, true), itemizedCost: itemize(s8Items), totalCost: total(s8Items), coordinatorDecision: "Approved", settlementOption: "Pay Now", settlementStatus: "Paid", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-23T10:00:00Z"), createdAt: at("2026-09-21T10:00:00Z") });
settle({ request: s8._id, student: S.S8._id, method: "Gateway", amount: total(s8Items), transactionReference: "TXN-2026-001207", status: "Failed", createdAt: at("2026-09-24T09:00:00Z") });
const s8Paid = settle({ request: s8._id, student: S.S8._id, method: "Wallet", amount: total(s8Items), transactionReference: "WAL-2026-000318", status: "Paid", createdAt: at("2026-09-24T09:20:00Z") });
wallet(S.S8, "Debit", total(s8Items), s8Paid._id, at("2026-09-24T09:20:00Z"));

// S9 — one rejected request, and last term's deferred charge that was cancelled (req 102).
extra({ student: S.S9._id, requestedBy: A.A5._id, courses: asked([["DMET 914", "New"]]), eligibilityChecks: checks(24, 28, true), itemizedCost: [], coordinatorDecision: "Rejected", responseNote: "The student's schedule is already complete for graduation.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-19T10:00:00Z"), createdAt: at("2026-09-18T10:00:00Z") });
const s9OldItems = [["DMET 911", "New"]];
// Its full status history (req 95), as the app records each step: what happened, who, when, and the statuses after it.
const s9OldEvents = [
  { action: "Submitted", actor: A.A5._id, at: at("2026-02-12T10:00:00Z"), coordinatorDecision: "Pending" },
  { action: "Approved", actor: COORDINATOR._id, at: at("2026-02-16T10:00:00Z"), coordinatorDecision: "Approved", settlementStatus: "Awaiting Payment Choice", note: "Approved." },
  { action: "Payment choice confirmed", actor: S.S9._id, at: at("2026-02-17T09:55:00Z"), coordinatorDecision: "Approved", settlementStatus: "Awaiting Payment Choice", settlementOption: "Next Installment" },
  { action: "Charge deferred", actor: S.S9._id, at: at("2026-02-17T10:00:00Z"), coordinatorDecision: "Approved", settlementStatus: "Deferred to Next Installment", settlementOption: "Next Installment" },
  { action: "Deferred charge cancelled", actor: COORDINATOR._id, at: at("2026-03-02T10:00:00Z"), coordinatorDecision: "Approved", settlementStatus: "Cancelled", settlementOption: "Next Installment" },
];
const s9Old = extra({ student: S.S9._id, requestedBy: A.A5._id, courses: asked(s9OldItems), eligibilityChecks: checks(24, 28, true), itemizedCost: itemize(s9OldItems), totalCost: total(s9OldItems), coordinatorDecision: "Approved", settlementOption: "Next Installment", settlementStatus: "Cancelled", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-02-16T10:00:00Z"), createdAt: at("2026-02-12T10:00:00Z"), events: s9OldEvents });
settle({ request: s9Old._id, student: S.S9._id, method: "Deferred", amount: total(s9OldItems), deferredChargeReference: "DEF-2026-0007", installmentLabel: "Winter 2026 installment", status: "Cancelled", reversedBy: COORDINATOR._id, reversedAt: at("2026-03-02T10:00:00Z"), createdAt: at("2026-02-17T10:00:00Z") });

// S3 — withdrawn by the advisor before a decision (req 96).
extra({ student: S.S3._id, requestedBy: A.A2._id, courses: asked([["CSEN 913", "New"]]), eligibilityChecks: checks(28, 27, false), itemizedCost: [], coordinatorDecision: "Withdrawn", respondedBy: A.A2._id, respondedAt: at("2026-09-23T10:00:00Z"), createdAt: at("2026-09-22T10:00:00Z") });

// --- Exit exams and graduation plans (req 103-115)
const exitExams = [
  { student: S.S8._id, requestedBy: A.A4._id, course: course("CSEN 604")._id, justification: "CSEN 604 is only offered in Spring, which clashes with the student's final bachelor term; no valid placement remains before graduation.", status: "Approved", responseNote: "Approved — an exit exam replaces CSEN 604.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-22T10:00:00Z"), createdAt: at("2026-09-20T10:00:00Z") },
  { student: S.S7._id, requestedBy: A.A4._id, course: course("CSEN 602")._id, justification: "CSEN 602 cannot be repeated before graduation: it is offered in Spring only and the student graduates after Spring 2027.", status: "Pending", createdAt: at("2026-09-29T10:00:00Z") },
].map((r) => ({ _id: oid(), updatedAt: r.respondedAt || r.createdAt, ...r }));

const assign = (codes, termKey) => codes.map((code) => ({ course: course(code)._id, academicTerm: TERMS[termKey]._id }));
const graduationPlans = [
  { student: S.S9._id, createdBy: A.A5._id, courseAssignments: assign(["DMET 1001", "DMET 1002", "DMET 1003", "HUMA 1001", "SEM 1001"], "S27"), status: "Accepted", submittedAt: at("2026-09-21T10:00:00Z"), responseNote: "Accepted — the student can graduate after Spring 2027.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-23T10:00:00Z"), createdAt: at("2026-09-19T10:00:00Z") },
  { student: S.S8._id, createdBy: A.A4._id, courseAssignments: [...assign(["CSEN 1001", "CSEN 1002", "CSEN 1003"], "S27"), ...assign(["HUMA 1001", "SEM 1001"], "U27")], exitExamCourse: course("CSEN 604")._id, status: "Submitted", submittedAt: at("2026-09-28T10:00:00Z"), createdAt: at("2026-09-23T10:00:00Z") },
  // req 83: Sherif Nagy graduates within a year (every remaining course in Spring 2027), so he may go up to 34 h.
  { student: S.S15._id, createdBy: A.A5._id, courseAssignments: assign(["CSEN 1001", "CSEN 1002", "CSEN 1003", "HUMA 1001", "SEM 1001"], "S27"), status: "Accepted", submittedAt: at("2026-09-22T10:00:00Z"), responseNote: "Accepted — the student graduates after Spring 2027.", respondedBy: COORDINATOR._id, respondedAt: at("2026-09-23T10:00:00Z") },
  // Private draft: only Tarek Adel (A4) may see it (req 106).
  { student: S.S7._id, createdBy: A.A4._id, courseAssignments: assign(["CSEN 1001", "CSEN 1002"], "S27"), status: "Draft", createdAt: at("2026-09-29T15:00:00Z") },
].map((p) => ({ _id: oid(), updatedAt: p.respondedAt || p.submittedAt || p.createdAt, ...p }));

// --- Schedule activity history (req 123-126): automatic process/reopen log
const history = [
  // Last term, by the advisor who has since been removed (req 12: her actions stay).
  { student: S.S4._id, action: "Processed", scheduleVersion: 0, performedBy: A.A7._id, date: at("2026-02-20T10:00:00Z") },
  { student: S.S4._id, action: "Reopened", scheduleVersion: 1, performedBy: COORDINATOR._id, reopeningReason: "Student passed the MATH 103 makeup; MATH 203 can now be added.", date: at("2026-02-24T10:00:00Z") },
  { student: S.S4._id, action: "Processed", scheduleVersion: 1, performedBy: COORDINATOR._id, date: at("2026-02-26T10:00:00Z") },
  // This term.
  { student: S.S10._id, action: "Processed", scheduleVersion: 0, performedBy: A.A5._id, date: at("2026-09-20T12:00:00Z") },
  { student: S.S10._id, action: "Reopened", scheduleVersion: 1, performedBy: A.A5._id, reopeningReason: "DE 202 was unattended and must be added as a mandatory course.", date: at("2026-09-27T10:00:00Z") },
  { student: S.S9._id, action: "Processed", scheduleVersion: 0, performedBy: A.A5._id, date: at("2026-09-24T13:00:00Z") },
].map((h) => ({ _id: oid(), createdAt: h.date, updatedAt: h.date, ...h }));

// --- Sprint 2 evaluation demo cases (docs/EVALUATION_GUIDE.md): enough Pending requests of each kind to show approval,
// rejection and withdrawal live, the payment situations, and more history for searching, filtering and exporting.
const row = (r) => ({ _id: oid(), updatedAt: r.respondedAt || r.createdAt, ...r });
const tutorialOf = (key, code) => scheduleSlot(key, code, "Tutorial");
// Slot changes (req 41-48): S19 to approve, S20 to reject, S21 for the student to withdraw.
slotChangeRequests.push(
  row({ student: S.S19._id, schedule: sched.S19._id, course: course("CSEN 701")._id, currentSlot: slotRef("CSEN 701", tutorialOf("S19", "CSEN 701")), preferenceNote: "My CSEN 701 tutorial clashes with my internship on that day. Any other tutorial group works for me.", status: "Pending", createdAt: at("2026-11-20T09:00:00Z") }),
  row({ student: S.S20._id, schedule: sched.S20._id, course: course("DMET 702")._id, currentSlot: slotRef("DMET 702", tutorialOf("S20", "DMET 702")), preferenceNote: "Could I move to a morning tutorial?", status: "Pending", createdAt: at("2026-11-21T12:00:00Z") }),
  row({ student: S.S21._id, schedule: sched.S21._id, course: course("CSEN 703")._id, currentSlot: slotRef("CSEN 703", tutorialOf("S21", "CSEN 703")), preferenceNote: "I'd prefer a later tutorial if one is free.", status: "Pending", createdAt: at("2026-11-22T15:00:00Z") })
);
// Mandatory-course removals (req 64-69): S19's to approve, S20's to reject.
removalRequests.push(
  row({ student: S.S19._id, course: course("CSEN 503")._id, requestedBy: A.A9._id, reason: "Incorrect mandatory designation: CSEN 503 was unattended because of a documented medical leave, so the first makeup applies.", status: "Pending", createdAt: at("2026-11-19T10:00:00Z") }),
  row({ student: S.S20._id, course: course("DMET 501")._id, requestedBy: A.A9._id, reason: "Deferral: the student asks to take DMET 501 next term to keep this term's load manageable.", status: "Pending", createdAt: at("2026-11-21T10:00:00Z") })
);
// Extra hours awaiting payment (req 90-93). S22: Approved, no choice yet, wallet 0 (insufficient). S23: chose Pay Now
// and his card payment failed, so he can retry.
const demoItems = [["CHEMP 102", "Repeated"]];
extra({ student: S.S22._id, requestedBy: A.A9._id, courses: asked(demoItems), eligibilityChecks: checks(28, 30, false), itemizedCost: itemize(demoItems), totalCost: total(demoItems), coordinatorDecision: "Approved", settlementStatus: "Awaiting Payment Choice", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-11-17T12:00:00Z"), createdAt: at("2026-11-14T10:00:00Z") });
const s23 = extra({ student: S.S23._id, requestedBy: A.A9._id, courses: asked(demoItems), eligibilityChecks: checks(28, 30, false), itemizedCost: itemize(demoItems), totalCost: total(demoItems), coordinatorDecision: "Approved", settlementOption: "Pay Now", settlementStatus: "Failed", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-11-17T12:30:00Z"), createdAt: at("2026-11-14T11:00:00Z") });
settle({ request: s23._id, student: S.S23._id, method: "Gateway", amount: total(demoItems), transactionReference: "TXN-2026-001388", status: "Failed", createdAt: at("2026-11-18T19:40:00Z") });
// More financial records across terms, methods and statuses for searching and filtering (req 98-101, 127).
const demoPaidItems = [["CSEN 911", "New"]];
const s25Old = extra({ student: S.S25._id, requestedBy: A.A9._id, courses: asked(demoPaidItems), eligibilityChecks: checks(24, 28, true), itemizedCost: itemize(demoPaidItems), totalCost: total(demoPaidItems), coordinatorDecision: "Approved", settlementOption: "Pay Now", settlementStatus: "Paid", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-02-16T12:00:00Z"), createdAt: at("2026-02-13T10:00:00Z") });
settle({ request: s25Old._id, student: S.S25._id, method: "Gateway", amount: total(demoPaidItems), transactionReference: "TXN-2026-000412", status: "Paid", createdAt: at("2026-02-17T10:00:00Z") });
const s26Old = extra({ student: S.S26._id, requestedBy: A.A9._id, courses: asked(demoPaidItems), eligibilityChecks: checks(24, 28, true), itemizedCost: itemize(demoPaidItems), totalCost: total(demoPaidItems), coordinatorDecision: "Approved", settlementOption: "Next Installment", settlementStatus: "Deferred to Next Installment", responseNote: "Approved.", respondedBy: COORDINATOR._id, respondedAt: at("2026-02-16T13:00:00Z"), createdAt: at("2026-02-13T11:00:00Z") });
settle({ request: s26Old._id, student: S.S26._id, method: "Deferred", amount: total(demoPaidItems), deferredChargeReference: "DEF-2026-0021", installmentLabel: "Summer 2026 installment", status: "Deferred", createdAt: at("2026-02-18T10:00:00Z") });
// Exit exams (req 108-109, 115): S25 Pending, S26 Rejected.
exitExams.push(
  row({ student: S.S25._id, requestedBy: A.A9._id, course: course("CSEN 603")._id, justification: "CSEN 603 is the student's only remaining failed course and is offered in Spring only, the student's final term.", status: "Pending", createdAt: at("2026-11-22T10:00:00Z") }),
  row({ student: S.S26._id, requestedBy: A.A9._id, course: course("CSEN 603")._id, justification: "The student asks to sit an exit exam for CSEN 603 instead of retaking it.", status: "Rejected", responseNote: "Rejected — CSEN 603 can still be retaken in Spring 2027 before graduation.", respondedBy: COORDINATOR._id, respondedAt: at("2026-11-12T10:00:00Z"), createdAt: at("2026-11-10T10:00:00Z") })
);
// Schedule activity history (req 123-126): more students, staff, dates and both actions.
history.push(...[
  { student: S.S2._id, action: "Processed", scheduleVersion: 0, performedBy: A.A1._id, date: at("2026-02-21T09:30:00Z") },
  { student: S.S3._id, action: "Processed", scheduleVersion: 0, performedBy: A.A1._id, date: at("2026-02-22T11:00:00Z") },
  { student: S.S5._id, action: "Processed", scheduleVersion: 0, performedBy: A.A3._id, date: at("2026-02-23T10:15:00Z") },
  { student: S.S5._id, action: "Reopened", scheduleVersion: 1, performedBy: A.A3._id, reopeningReason: "EDPT 201 was failed in the makeup and must be added.", date: at("2026-03-01T12:00:00Z") },
  { student: S.S5._id, action: "Processed", scheduleVersion: 1, performedBy: A.A3._id, date: at("2026-03-03T09:00:00Z") },
  { student: S.S6._id, action: "Processed", scheduleVersion: 0, performedBy: A.A3._id, date: at("2026-02-24T14:00:00Z") },
  { student: S.S7._id, action: "Processed", scheduleVersion: 0, performedBy: A.A4._id, date: at("2026-02-25T10:00:00Z") },
  { student: S.S8._id, action: "Processed", scheduleVersion: 0, performedBy: A.A4._id, date: at("2026-07-10T10:00:00Z") },
  { student: S.S8._id, action: "Reopened", scheduleVersion: 1, performedBy: COORDINATOR._id, reopeningReason: "Summer offering of CSEN 704 was cancelled; another course must replace it.", date: at("2026-07-12T13:00:00Z") },
  { student: S.S8._id, action: "Processed", scheduleVersion: 1, performedBy: COORDINATOR._id, date: at("2026-07-13T09:00:00Z") },
  { student: S.S25._id, action: "Processed", scheduleVersion: 0, performedBy: A.A9._id, date: at("2026-02-26T10:00:00Z") },
  { student: S.S26._id, action: "Processed", scheduleVersion: 0, performedBy: A.A9._id, date: at("2026-02-26T11:30:00Z") },
].map((h) => ({ _id: oid(), createdAt: h.date, updatedAt: h.date, ...h })));

// req 121: the Coordinator's advising-deadline reminder, worded and counted exactly as DeadlineReminderService
// does it: every active Advising Student with an assigned Advisor whose Winter 2026 schedule is not Processed is open.
const openSchedules = ADVISING.filter(
  (s) => s.active !== false && advising[s.key].assignedAdvisor && advisingSchedules[s.key]?.status !== "Processed"
).length;
const deadlineText = TERMS.W26.advisingDeadline.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// --- In-app notifications (req 5, 117-121). `type` names are suggestions for NotificationService.
const notify = (user, type, message, isRead, date) => ({ _id: oid(), recipient: user._id, type, message, isRead, createdAt: at(date), updatedAt: at(date) });
const notifications = [
  notify(S.S3, "ScheduleReadyForReview", "Your Winter 2026 schedule is ready for your review.", false, "2026-09-26T11:00:00Z"),
  notify(S.S3, "SlotChangeDecision", `Your slot-change request for CSEN 703 was approved: tutorial group ${s3Tutorial.groupNumber}.`, true, "2026-09-27T10:00:00Z"),
  notify(S.S3, "SlotChangeDecision", "Your slot-change request for CSEN 704 was rejected.", false, "2026-09-28T09:00:00Z"),
  notify(S.S4, "ScheduleReadyForReview", "Your Winter 2026 schedule is ready for your review.", true, "2026-09-25T09:00:00Z"),
  notify(A.A2, "SlotChangeSubmitted", "Nada Khaled submitted a slot-change request for CSEN 301 (tutorial).", false, "2026-09-27T14:00:00Z"),
  notify(COORDINATOR, "ExtraHoursActionRequired", "An extra-hours request for Omar Tamer needs your decision.", false, "2026-09-28T10:00:00Z"),
  notify(COORDINATOR, "MandatoryRemovalActionRequired", "A mandatory-course removal request for Mariam Adel (MATH 301) needs your decision.", false, "2026-09-24T11:00:00Z"),
  notify(COORDINATOR, "ExitExamActionRequired", "An exit-exam request for Hassan Wael (CSEN 602) needs your decision.", false, "2026-09-29T10:00:00Z"),
  notify(COORDINATOR, "GraduationPlanSubmitted", "Tarek Adel submitted a graduation plan for Salma Yasser.", true, "2026-09-28T10:00:00Z"),
  notify(S.S6, "ExtraHoursDecision", `Your extra-hours request was approved (EGP ${total(s6Items)}). Choose how to pay.`, false, "2026-09-27T12:00:00Z"),
  notify(S.S6, "Refund", `EGP ${total(s6OldItems)} was refunded to your wallet.`, true, "2026-03-01T10:00:00Z"),
  notify(S.S7, "DeferredCharge", `EGP ${total(s7Items)} was added to your Spring 2027 installment.`, false, "2026-09-25T10:00:00Z"),
  notify(S.S8, "PaymentFailed", "Your card payment did not go through. You can try again.", true, "2026-09-24T09:00:00Z"),
  notify(S.S8, "PaymentReceived", `Payment of EGP ${total(s8Items)} received from your wallet.`, false, "2026-09-24T09:20:00Z"),
  notify(S.S8, "ExitExamDecision", "Your exit-exam request for CSEN 604 was approved.", false, "2026-09-22T10:00:00Z"),
  notify(S.S9, "ScheduleProcessed", "Your Winter 2026 schedule was processed. You can now download it.", true, "2026-09-24T13:00:00Z"),
  notify(S.S9, "GraduationPlanDecision", "Your graduation plan was accepted.", false, "2026-09-23T10:00:00Z"),
  notify(S.S10, "ScheduleReopened", "Your schedule was reopened: DE 202 must be added.", false, "2026-09-27T10:00:00Z"),
  notify(A.A5, "AdvisorAssigned", "Layla Mahmoud is now one of your advising students.", true, "2026-09-01T10:00:00Z"),
  notify(A.A1, "DeadlineReminder", "The advising deadline is 20 Dec 2026. Mariam Adel's schedule is still a draft.", false, "2026-09-30T08:00:00Z"),
  notify(ADMIN, "OfferingsMissing", "Spring 2027 has no course offerings yet. Create them or duplicate them from Spring 2026.", false, "2026-09-30T09:00:00Z"),
  notify(ADMIN, "TermCreated", "Winter 2027 was added to the academic calendar.", true, "2026-09-10T09:00:00Z"),
  notify(normal.N07, "SwapRequestAvailable", "A whole-schedule swap request matching your group is open.", false, "2026-09-25T10:00:00Z"),
  notify(normal.N06, "SwapCompleted", "Your swap is complete. You are now in group 2.", true, "2026-09-23T12:30:00Z"),
  notify(normal.N08, "SwapCompleted", "Your swap is complete. You are now in group 1.", true, "2026-09-23T12:30:00Z"),
  // Sprint 2 evaluation demo cases.
  notify(A.A9, "SlotChangeSubmitted", "Youssef Hamdy submitted a slot-change request for CSEN 701 (tutorial).", false, "2026-11-20T09:00:00Z"),
  notify(A.A9, "SlotChangeSubmitted", "Nourhan Adel submitted a slot-change request for DMET 702 (tutorial).", false, "2026-11-21T12:00:00Z"),
  notify(A.A9, "SlotChangeSubmitted", "Hoda Mansour submitted a slot-change request for CSEN 703 (tutorial).", false, "2026-11-22T15:00:00Z"),
  notify(COORDINATOR, "MandatoryRemovalActionRequired", "A mandatory-course removal request for Youssef Hamdy (CSEN 503) needs your decision.", false, "2026-11-19T10:00:00Z"),
  notify(COORDINATOR, "MandatoryRemovalActionRequired", "A mandatory-course removal request for Nourhan Adel (DMET 501) needs your decision.", false, "2026-11-21T10:00:00Z"),
  notify(COORDINATOR, "ExitExamActionRequired", "An exit-exam request for Omar Galal (CSEN 603) needs your decision.", false, "2026-11-22T10:00:00Z"),
  notify(COORDINATOR, "GraduationPlanSubmitted", "Dina Samir submitted a graduation plan for Omar Galal.", false, "2026-11-23T10:00:00Z"),
  notify(COORDINATOR, "GraduationPlanSubmitted", "Dina Samir submitted a graduation plan for Rana Sami.", false, "2026-11-23T11:00:00Z"),
  notify(S.S22, "ExtraHoursDecision", `Your extra-hours request was approved (EGP ${total(demoItems)}). Choose how to pay.`, false, "2026-11-17T12:00:00Z"),
  notify(S.S23, "ExtraHoursDecision", `Your extra-hours request was approved (EGP ${total(demoItems)}). Choose how to pay.`, true, "2026-11-17T12:30:00Z"),
  notify(S.S23, "PaymentFailed", "Your card payment did not go through. You can try again.", false, "2026-11-18T19:40:00Z"),
  notify(S.S26, "ExitExamDecision", "Your exit-exam request for CSEN 603 was rejected.", false, "2026-11-12T10:00:00Z"),
  // req 121: the Coordinator's deadline reminder (the Alerts page opens the People list from it).
  notify(COORDINATOR, "DeadlineReminder", `The advising deadline is ${deadlineText}. Assigned schedules still open: ${openSchedules}.`, false, "2026-11-27T08:00:00Z"),
  notify(normal.N03, "SwapRequestAvailable", "A whole-schedule swap request matching your group is open.", false, "2026-11-20T10:00:00Z"),
];

// Status history (req 95) for every seeded extra-hours request that doesn't list its own: the steps the app
// records, worked out from the request and its payment records, with the same action names the app writes.
const minutesAfter = (date, minutes) => new Date(new Date(date).getTime() + minutes * 60000);
for (const r of extraRequests) {
  if (r.events) continue;
  const events = [];
  const step = (action, actor, when, after, note) =>
    events.push({ action, actor, at: when, coordinatorDecision: after.decision, ...(after.status ? { settlementStatus: after.status } : {}), ...(after.option ? { settlementOption: after.option } : {}), ...(note ? { note } : {}) });
  step("Submitted", r.requestedBy, r.createdAt, { decision: "Pending" });
  if (r.coordinatorDecision === "Withdrawn") {
    step("Withdrawn", r.respondedBy || r.requestedBy, r.respondedAt || minutesAfter(r.createdAt, 60), { decision: "Withdrawn" });
  } else if (r.coordinatorDecision === "Rejected") {
    step("Rejected", r.respondedBy, r.respondedAt, { decision: "Rejected" }, r.responseNote);
  } else if (r.coordinatorDecision === "Approved") {
    step("Approved", r.respondedBy, r.respondedAt, { decision: "Approved", status: "Awaiting Payment Choice" }, r.responseNote);
    const option = r.settlementOption;
    const paid = settlements.filter((s) => s.request.equals(r._id)).sort((a, b) => a.createdAt - b.createdAt);
    const first = paid[0];
    // the student picks how to pay a little before paying (or a day after the approval when nothing is recorded)
    const paidAt = first?.createdAt || minutesAfter(r.respondedAt, 24 * 60);
    if (option) step("Payment choice confirmed", r.student, minutesAfter(paidAt, -5), { decision: "Approved", status: "Awaiting Payment Choice", option });
    const after = (status) => ({ decision: "Approved", status, option });
    // One step (or two for a card) per recorded payment attempt, in order, then its reversal if it was undone.
    let current = "Awaiting Payment Choice";
    for (const s of paid) {
      if (s.method === "Deferred") {
        step("Charge deferred", r.student, s.createdAt, after((current = "Deferred to Next Installment")));
      } else if (s.method === "Wallet") {
        step("Wallet payment succeeded", r.student, s.createdAt, after((current = "Paid")));
      } else {
        step("Card payment started", r.student, minutesAfter(s.createdAt, -2), after(current));
        if (s.status === "Failed") step("Card payment failed", r.student, s.createdAt, after((current = "Failed")), s.failureReason || "The card was declined.");
        else step("Card payment succeeded", r.student, s.createdAt, after((current = "Paid")));
      }
      if (s.reversedAt) {
        const action = s.method === "Deferred" ? "Deferred charge cancelled" : "Payment refunded";
        step(action, s.reversedBy || r.respondedBy, s.reversedAt, after((current = s.method === "Deferred" ? "Cancelled" : "Refunded")));
      }
    }
    // No payment record, but a settled status: one step that matches it.
    if (!paid.length && r.settlementStatus && r.settlementStatus !== "Awaiting Payment Choice") {
      const action = { Paid: "Card payment succeeded", "Deferred to Next Installment": "Charge deferred", Failed: "Card payment failed" }[r.settlementStatus];
      if (action) step(action, r.student, paidAt, after(r.settlementStatus));
    }
  }
  r.events = events;
}

// =============================================================================
// 10. Wipe and insert
// =============================================================================
const strip = ({ hours, group, code, ...rest }) => rest; // drop seed-only helper fields

// Sprint 2 evaluation: a SUBMITTED graduation plan for S25 and S26 that passes today's rules (req 103-107), so the
// Coordinator can accept one and reject the other live (req 113). The plan is built with the server's own rules
// (GraduationPlanService: the remaining required courses, the next Winter/Spring/Summer terms, offering seasons,
// prerequisite order, the credit-hour limit per term) and checked with checkPlan before it is saved, so it stays
// valid whatever the catalogue holds. Runs after everything else is inserted.
async function buildDemoPlans() {
  const Plans = require("../services/GraduationPlanService");
  for (const [key, minutes] of [["S25", 0], ["S26", 60]]) {
    const student = await User.findById(advising[key]._id).lean();
    const ctx = await Plans.loadContext(student);
    const byId = new Map(ctx.required.map((c) => [String(c._id), c]));
    const placedAt = new Map(); // course id -> term index
    const load = ctx.terms.map(() => 0);
    let progress = true;
    while (placedAt.size < ctx.required.length && progress) {
      progress = false;
      for (const c of ctx.required) {
        const id = String(c._id);
        if (placedAt.has(id)) continue;
        const prereqs = (c.prerequisites || []).map((p) => String(p._id ?? p)).filter((p) => ctx.unfinishedIds.has(p));
        if (prereqs.some((p) => byId.has(p) && !placedAt.has(p))) continue; // its prerequisite is not placed yet
        const after = Math.max(-1, ...prereqs.filter((p) => placedAt.has(p)).map((p) => placedAt.get(p)));
        const index = ctx.terms.findIndex((t, i) => i > after && (c.offeringSeason || []).includes(t.season) && load[i] + c.creditHours <= ctx.limit);
        if (index === -1) continue;
        placedAt.set(id, index);
        load[index] += c.creditHours;
        progress = true;
      }
    }
    const assignments = [...placedAt].map(([course, i]) => ({ course, academicTerm: String(ctx.terms[i]._id) }));
    const problems = Plans.checkPlan(ctx, assignments, undefined);
    if (problems.length) {
      console.warn(`  (no demo graduation plan for ${student.fullName}: ${problems.map((p) => p.message || p).join("; ")})`);
      continue;
    }
    const submittedAt = new Date(at("2026-11-23T10:00:00Z").getTime() + minutes * 60000);
    await GraduationPlan.create({ student: student._id, createdBy: ADVISORS.A9._id, courseAssignments: assignments, status: "Submitted", submittedAt, createdAt: at("2026-11-20T10:00:00Z") });
  }
}

// Exam timetabling: the demo scenario, built with the real services (the generator, the second-chance list and a
// Coordinator's move), so its rooms, pins and change log are exactly what the app itself would write.
//   - Midterm (7-19 Nov 2026, over): generated and Published (V1) on 25 Oct; its students were told then.
//   - Final (16-28 Jan 2027): generated, not published yet. Karim Nabil (S9, DMET 9, Processed schedule) is on CSEN 913's
//     second-chance list, and the Coordinator moved DMET 902 into CSEN 913's session, so that day he has two finals at
//     once and then the second-chance midterm: one clash and one second-chance overload, his alone (no one else takes
//     both courses). Moving either exam out fixes it; then the Administrator publishes the Final.
async function buildExamScenario() {
  const { generate, loadPeriodContext } = require("../services/ExamTimetableService");
  const { addStudent } = require("../services/ExamSecondChanceService");
  const { moveExam } = require("../services/ExamMoveService");
  const { studentsOfPeriod } = require("../services/ExamPublishService");
  const [midterm, final] = EXAM_PERIODS;
  const examOf = async (periodId, code) => {
    const exam = await Exam.findOne({ examPeriod: periodId, course: course(code)._id }).lean();
    if (!exam || exam.status !== "Scheduled") throw new Error(`Exam scenario: ${code} has no place in the generated Final (status ${exam?.status ?? "missing"}).`);
    return exam;
  };

  await generate(midterm._id);
  await ExamPeriod.updateOne({ _id: midterm._id }, { $set: { status: "Published", revision: 1, generatedAt: at("2026-10-20T10:00:00Z"), publishedAt: at("2026-10-25T10:00:00Z") } });
  const midtermStudents = studentsOfPeriod(await loadPeriodContext(midterm._id));
  await Notification.insertMany(midtermStudents.map((id) => notify({ _id: id }, "ExamTimetablePublished", "Your Winter 2026 midterm exam timetable is published.", true, "2026-10-25T10:00:00Z")));

  await generate(final._id);
  const cs913 = await examOf(final._id, "CSEN 913");
  await addStudent(final._id, cs913._id, advising.S9._id, COORDINATOR._id, "Missed the midterm: medical excuse");
  const dmet902 = await examOf(final._id, "DMET 902");
  const target = { date: cs913.date.toISOString().slice(0, 10), session: cs913.session };
  const moved = await moveExam(final._id, dmet902._id, { ...target, reason: "Instructor away on the original date", confirm: true }, COORDINATOR._id);
  if (!moved.moved || moved.impact.newClashes !== 1) throw new Error(`Exam scenario: the DMET 902 move should clash for Karim Nabil alone (${JSON.stringify(moved.impact)}).`);
  // Fixed dates, like the rest of the seed's history.
  await ExamPeriod.updateOne({ _id: final._id }, { $set: { generatedAt: at("2026-11-30T10:00:00Z") } });
  await Exam.collection.updateOne({ _id: cs913._id }, { $set: { "secondChance.students.$[].addedAt": at("2026-11-25T10:00:00Z") } });
  await ExamChangeLog.collection.updateMany({ examPeriod: final._id }, { $set: { createdAt: at("2026-12-01T10:00:00Z"), updatedAt: at("2026-12-01T10:00:00Z") } });
  console.log(`  Exam scenario: Midterm published (${midtermStudents.length} students told); Final generated, DMET 902 moved onto CSEN 913 (${target.date}, session ${target.session}) -> Karim Nabil clashes.`);
}

async function seed() {
  await connectDB();
  const dbName = mongoose.connection.name;
  console.log(`Seeding database "${dbName}" — every USMS collection will be wiped first.`);

  await Promise.all(ALL_MODELS.map((Model) => Model.deleteMany({})));
  await mongoose.connection.db.collection("sessions").deleteMany({}); // old logins point at deleted users
  await Promise.all(ALL_MODELS.map((Model) => Model.init())); // make sure unique indexes exist

  const users = [ADMIN, COORDINATOR, ...Object.values(ADVISORS), ...Object.values(advising), ...Object.values(normal), ...INSTRUCTOR_ACCOUNTS];
  const emails = users.map((u) => u.gucEmail);
  const repeated = emails.filter((email, i) => emails.indexOf(email) !== i);
  if (repeated.length) throw new Error(`Two seeded accounts share an email: ${repeated.join(", ")}`);
  await User.insertMany(users.map(strip));
  const appointmentSeed = createAppointmentSeedData();
  await AdvisorOfficeHours.insertMany(appointmentSeed.officeHours);
  await Appointment.insertMany(appointmentSeed.appointments);
  await Course.insertMany(Object.values(courses).map(strip));
  await AcademicTerm.insertMany(Object.values(TERMS));
  await CourseOffering.insertMany(Object.values(offerings).flatMap((t) => Object.values(t)).map(strip));
  await StandardScheduleTemplate.insertMany(Object.values(templates));
  await NormalStudentSchedule.insertMany(Object.values(normalSchedules));
  await AdvisingStudentSchedule.insertMany(Object.values(advisingSchedules));
  await SwapRequest.insertMany(swapRequests);
  await TranscriptEntry.insertMany(transcriptEntries);
  await SchedulingPreference.insertMany(preferences);
  await SlotChangeRequest.insertMany(slotChangeRequests);
  await MandatoryCourseRemovalRequest.insertMany(removalRequests);
  await ExtraHoursRequest.insertMany(extraRequests);
  await ExtraHoursSettlement.insertMany(settlements);
  await WalletTransaction.insertMany(walletTx);
  await ExitExamRequest.insertMany(exitExams);
  await GraduationPlan.insertMany(graduationPlans);
  await ScheduleActivityHistory.insertMany(history);
  await Notification.insertMany(notifications);
  await Room.insertMany(EXAM_ROOMS);
  await ExamPeriod.insertMany(EXAM_PERIODS);
  const publishedW26 = Object.values(offerings.W26).filter((o) => o.publicationStatus === "Published");
  await Exam.insertMany(EXAM_PERIODS.flatMap((period) =>
    publishedW26.map((o) => ({ examPeriod: period._id, offering: o._id, course: o.course, status: "Unplaced" }))));
  await buildExamScenario();
  // Sprint 3: friends between students. Malak Tarek (the main Normal Student demo account) has two friends, two
  // requests to answer (accept one, decline the other) and one she sent (to cancel). Two Advising Students are friends
  // and one has a request waiting. Mostafa Gamal, Habiba Essam, Karim Ashraf and Nour Ehab have none: the Postman
  // folder "friends" uses them and leaves them as it found them.
  const friendship = (from, to, status, date) => ({
    requester: from._id, recipient: to._id, pairKey: Friendship.pairKeyOf(from._id, to._id), status,
    ...(status === "Accepted" ? { acceptedAt: at(date) } : {}), createdAt: at(date), updatedAt: at(date),
  });
  await Friendship.insertMany([
    friendship(normal.N04, normal.N07, "Accepted", "2026-10-02T10:00:00Z"), // Malak Tarek - Adam Fady
    friendship(normal.N09, normal.N04, "Accepted", "2026-10-05T12:00:00Z"), // Yara Nabil - Malak Tarek
    friendship(normal.N06, normal.N08, "Accepted", "2026-09-20T09:00:00Z"), // Jana Walid - Lina Sherif
    friendship(normal.N05, normal.N04, "Pending", "2026-12-01T10:00:00Z"), // Ziad Khaled -> Malak Tarek (to accept)
    friendship(normal.N10, normal.N04, "Pending", "2026-12-02T15:30:00Z"), // Hamza Samy -> Malak Tarek (to decline)
    friendship(normal.N04, normal.N11, "Pending", "2026-12-03T11:00:00Z"), // Malak Tarek -> Rana Amr (to cancel)
    // Joining a friend's group: Ali Hassan (CS semester 1, group 1, no swap request) sees "Join Seif's group (2)" on
    // Seif Ahmed's timetable (same courses), and why he can't join Rana Amr's (semester 5, other courses).
    friendship(normal.N01, normal.N03, "Accepted", "2026-10-12T10:00:00Z"), // Ali Hassan - Seif Ahmed
    friendship(normal.N11, normal.N01, "Accepted", "2026-10-15T10:00:00Z"), // Rana Amr - Ali Hassan
    friendship(advising.S3, advising.S4, "Accepted", "2026-10-10T10:00:00Z"), // Ahmed Samir - Nada Khaled
    friendship(advising.S6, advising.S3, "Pending", "2026-12-02T09:00:00Z"), // Farah Hesham -> Ahmed Samir
  ]);
  await buildDemoPlans();
  // CalendarIntegration stays empty: it needs real Google OAuth tokens (req 116).

  console.log("\nInserted:");
  for (const Model of ALL_MODELS) console.log(`  ${Model.modelName.padEnd(30)} ${await Model.countDocuments()}`);

  console.log(`\nEvery account's password: ${SEED_PASSWORD}`);
  console.log(`  Administrator   ${ADMIN.gucEmail}`);
  console.log(`  Coordinator     ${COORDINATOR.gucEmail}`);
  for (const [key, a] of Object.entries(ADVISORS)) {
    console.log(`  Advisor ${key}      ${a.gucEmail.padEnd(32)} ${a.inAdvisingSystem ? "" : "(not in the advising system)"}`);
  }
  for (const s of ADVISING) {
    const u = advising[s.key];
    console.log(`  Advising ${s.key.padEnd(4)}  ${u.gucEmail.padEnd(40)} ${s.status}${u.isActive ? "" : " (deactivated)"}`);
  }
  console.log(`  Normal students: ${normal.N01.gucEmail} ... (${NORMAL.length} accounts, see NORMAL in seed.js)`);
  console.log(`  Lecturers: ${INSTRUCTOR_ACCOUNTS[0].gucEmail} (${INSTRUCTOR_ACCOUNTS[0].fullName}) ... (${INSTRUCTORS.length}, see INSTRUCTORS in seed.js)`);
  console.log(`  TAs: ${INSTRUCTOR_ACCOUNTS[INSTRUCTORS.length].gucEmail} (${INSTRUCTOR_ACCOUNTS[INSTRUCTORS.length].fullName}) ... (${TEACHING_ASSISTANTS.length}, see TEACHING_ASSISTANTS in seed.js)`);
  console.log(`\nReal inboxes (req 2 OTP, req 11/13 advisor emails): ${REAL_EMAILS.join(", ")}`);

  await disconnectDB();
}

seed().catch(async (err) => {
  console.error("Seeding failed:", err);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
