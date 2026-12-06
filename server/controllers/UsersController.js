/**
 * controllers/UsersController.js
 *
 * Request handlers for the `users` resource: Profiles, the Coordinator/Admin
 * student directory, and advisor management (req 4, 6-15, 50-53). Each
 * handler is wired to its method, path and role guard in
 * routes/UsersRoutes.js, mounted at /api/users.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

const mongoose = require("mongoose");
const User = require("../models/User");
const WalletTransaction = require("../models/WalletTransaction");
const ExtraHoursSettlement = require("../models/ExtraHoursSettlement");
const WorkflowStatusService = require("../services/WorkflowStatusService");
const Course = require("../models/Course");
const AcademicRecordsService = require("../services/AcademicRecordsService");
const CreditHoursService = require("../services/CreditHoursService");
const BachelorProjectService = require("../services/BachelorProjectService");
const EmailService = require("../services/EmailService");
const NotificationService = require("../services/NotificationService");
const AppointmentService = require("../services/AppointmentService");
const {
  PENDING_REQUEST_TYPES,
  findStudentIdsByPendingRequestType,
  computePendingRequestTypes,
} = require("../services/AdvisorDirectoryService");

const STUDENT_ROLES = ["NormalStudent", "AdvisingStudent"];
const STUDENT_TYPE_LABEL = { NormalStudent: "Normal", AdvisingStudent: "Advising" };
const MAJORS = ["CS", "DMET"];
const STANDINGS = ["Good Academic Standing", "Probation"];
const ADVISING_REASONS = [
  "Probation",
  "More Than Two Failed Courses",
  "Unattended Courses",
  "Undeclared Major",
  "Transfer",
];
const ACCOUNT_STATUSES = ["active", "inactive"];
const SORT_FIELDS = ["fullName", "studentId", "studentType", "major", "currentSemester", "advisor", "workflowStatus", "lastUpdate"];
const MAX_PAGE_SIZE = 100;

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// A NUL character is dropped: MongoDB refuses it inside a pattern, and no stored name, ID or code contains one.
const escapeRegex = (text) => text.replace(/\0/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Reads one query param as a trimmed string; "" and missing both mean "not set".
function param(req, name) {
  const value = req.query[name];
  if (value === undefined) return "";
  if (typeof value !== "string") throw httpError(400, `Query parameter "${name}" must be a single value`);
  return value.trim();
}

function oneOf(value, allowed, name) {
  if (value && !allowed.includes(value)) throw httpError(400, `Invalid ${name}. Allowed values: ${allowed.join(", ")}`);
  return value;
}

// One student as shown in the directory list and the detail view.
function studentRow(student, workflow) {
  const advisor = student.assignedAdvisor;
  return {
    id: student._id,
    fullName: student.fullName,
    gucEmail: student.gucEmail,
    studentId: student.studentId || null,
    role: student.role,
    studentType: STUDENT_TYPE_LABEL[student.role],
    major: student.major || null,
    currentSemester: student.currentSemester ?? null,
    academicStanding: student.academicStanding || null,
    isActive: student.isActive !== false,
    assignedAdvisor:
      advisor && advisor.fullName ? { id: advisor._id, fullName: advisor.fullName, gucEmail: advisor.gucEmail } : null,
    workflowStatus: workflow.status,
    blockingStep: workflow.blockingStep,
    lastUpdate: workflow.lastUpdate,
    groupNumber: workflow.groupNumber ?? null, // req 30 follow-up — current group, Normal Students only.
    academicTerm: workflow.academicTerm ?? null, // the term the status and group are for, e.g. "Winter 2026"
  };
}

// GET /api/users/me — req 4 — Return the fields applicable to the caller's own role.
async function getMyProfile(req, res) {
  const user = await User.findById(req.user._id)
    .select("-password -passwordResetOTP")
    .populate("assignedAdvisor", "fullName gucEmail")
    .lean();
  if (!user) throw httpError(404, "User not found");

  if (STUDENT_ROLES.includes(user.role)) {
    const workflow = await WorkflowStatusService.computeForStudents([user]);
    const profile = studentRow(user, workflow.get(String(user._id)));
    return res.json({ success: true, data: profile, error: null });
  }

  // `id` matches the student profile above; the client uses it to recognise the logged-in staff member
  // (e.g. the Advisor's "my students" count on the advising-students page).
  res.json({
    success: true,
    data: {
      id: user._id,
      fullName: user.fullName,
      gucEmail: user.gucEmail,
      role: user.role,
      // Sprint 3: an Instructor is a Lecturer (lectures only) or a TA (tutorials and labs only)
      ...(user.role === "Instructor" ? { teachingRole: user.teachingRole ?? null } : {}),
    },
    error: null,
  });
}

// GET /api/users — req 6,7,8,9 — List/search/filter all students (Coordinator/Administrator). Query params: search, plus one per filterable field.
// Query: search, studentType (NormalStudent|AdvisingStudent), advisor (user id or "unassigned"), major, semester,
// standing, status, blockingStep, accountStatus (active|inactive), sortBy, sortDir (asc|desc), page, limit.
async function listStudents(req, res) {
  const search = param(req, "search");
  const studentType = oneOf(param(req, "studentType"), STUDENT_ROLES, "studentType");
  const advisor = param(req, "advisor");
  const major = oneOf(param(req, "major"), MAJORS, "major");
  const standing = oneOf(param(req, "standing"), STANDINGS, "standing");
  const status = oneOf(
    param(req, "status"),
    [...WorkflowStatusService.NORMAL_STATUSES, ...WorkflowStatusService.ADVISING_STATUSES],
    "status"
  );
  const blockingStep = oneOf(param(req, "blockingStep"), WorkflowStatusService.BLOCKING_STEPS, "blockingStep");
  const accountStatus = oneOf(param(req, "accountStatus"), ACCOUNT_STATUSES, "accountStatus");
  const sortBy = oneOf(param(req, "sortBy") || "fullName", SORT_FIELDS, "sortBy");
  const sortDir = oneOf(param(req, "sortDir") || "asc", ["asc", "desc"], "sortDir");

  const semesterText = param(req, "semester");
  const semester = semesterText === "" ? null : Number(semesterText);
  if (semester !== null && !Number.isInteger(semester)) throw httpError(400, "semester must be a whole number");

  // req 30 follow-up: ?academicTerm=<id> computes status and groupNumber for that term instead of the current one
  // (e.g. the Assign students page for next term's templates). Unknown term -> 404.
  const academicTermId = param(req, "academicTerm");
  if (academicTermId && !mongoose.isValidObjectId(academicTermId)) throw httpError(400, "academicTerm must be an academic term id");

  const page = Math.max(1, parseInt(param(req, "page"), 10) || 1);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(param(req, "limit"), 10) || 25));

  if (advisor && advisor !== "unassigned" && !mongoose.isValidObjectId(advisor)) {
    throw httpError(400, 'advisor must be an advisor id or "unassigned"');
  }

  // Filters stored on the User document run in the database.
  const query = { role: studentType || { $in: STUDENT_ROLES } };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    query.$or = [{ studentId: pattern }, { fullName: pattern }, { gucEmail: pattern }];
  }
  if (advisor === "unassigned") query.assignedAdvisor = null;
  else if (advisor) query.assignedAdvisor = advisor;
  if (major) query.major = major;
  if (semester !== null) query.currentSemester = semester;
  if (standing) query.academicStanding = standing;
  if (accountStatus === "active") query.isActive = { $ne: false };
  if (accountStatus === "inactive") query.isActive = false;

  const students = await User.find(query)
    .select("-password -passwordResetOTP")
    .populate("assignedAdvisor", "fullName gucEmail")
    .lean();

  // Workflow status and blocking step are computed, so they are filtered after the database step.
  const workflow = await WorkflowStatusService.computeForStudents(students, { academicTermId: academicTermId || undefined });
  let rows = students.map((s) => studentRow(s, workflow.get(String(s._id))));
  if (status) rows = rows.filter((r) => r.workflowStatus === status);
  if (blockingStep) rows = rows.filter((r) => r.blockingStep === blockingStep);

  const direction = sortDir === "desc" ? -1 : 1;
  // "advisor" sorts by the assigned advisor's name; every other field is a column of the row.
  const valueOf = (row) => (sortBy === "advisor" ? row.assignedAdvisor?.fullName ?? null : row[sortBy]);
  rows.sort((a, b) => {
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === y) return a.fullName.localeCompare(b.fullName);
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    if (sortBy === "lastUpdate") return (new Date(x) - new Date(y)) * direction;
    if (typeof x === "number") return (x - y) * direction;
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * direction;
  });

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  res.json({
    success: true,
    data: { students: rows.slice(start, start + limit), total, page, limit, totalPages },
    error: null,
  });
}

// GET /api/users/studentFilters — req 8 — Every value the student filter dropdowns can offer.
async function getStudentFilterOptions(req, res) {
  const [semesters, advisors] = await Promise.all([
    User.distinct("currentSemester", { role: { $in: STUDENT_ROLES }, currentSemester: { $ne: null } }),
    User.find({ role: "Advisor" }).select("fullName gucEmail inAdvisingSystem").sort({ fullName: 1 }).lean(),
  ]);
  res.json({
    success: true,
    data: {
      studentTypes: STUDENT_ROLES.map((role) => ({ value: role, label: STUDENT_TYPE_LABEL[role] })),
      majors: MAJORS,
      semesters: semesters.sort((a, b) => a - b),
      standings: STANDINGS,
      normalStatuses: WorkflowStatusService.NORMAL_STATUSES,
      advisingStatuses: WorkflowStatusService.ADVISING_STATUSES,
      blockingSteps: WorkflowStatusService.BLOCKING_STEPS,
      accountStatuses: ACCOUNT_STATUSES,
      advisors: advisors.map((a) => ({
        id: a._id,
        fullName: a.fullName,
        gucEmail: a.gucEmail,
        inAdvisingSystem: a.inAdvisingSystem === true,
      })),
    },
    error: null,
  });
}

// GET /api/users/advisors — req 8,11,12,14,52 — List advisors (helper for the advisor dropdowns and filters).
async function listAdvisors(req, res) {
  const advisors = await User.find({ role: "Advisor" })
    .select("fullName gucEmail isActive inAdvisingSystem")
    .sort({ fullName: 1 })
    .lean();
  res.json({
    success: true,
    data: advisors.map((a) => ({
      id: a._id,
      fullName: a.fullName,
      gucEmail: a.gucEmail,
      isActive: a.isActive !== false,
      inAdvisingSystem: a.inAdvisingSystem === true,
    })),
    error: null,
  });
}

const STAFF_ROLES = ["Advisor", "Coordinator", "Administrator"];

// GET /api/users/staff — req 10 follow-up — List staff accounts (Coordinator/Administrator weren't
// listable anywhere before; Advisor already has its own list at /advisors, included here too for
// one unified view). Administrator only, since this exists to find a target for setActiveStatus.
// Query: role (one of STAFF_ROLES, optional), search (name or email, optional).
async function listStaff(req, res) {
  const role = oneOf(param(req, "role"), STAFF_ROLES, "role");
  const search = param(req, "search");

  const query = { role: role || { $in: STAFF_ROLES } };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    query.$or = [{ fullName: pattern }, { gucEmail: pattern }];
  }

  const staff = await User.find(query).select("fullName gucEmail role isActive inAdvisingSystem").sort({ fullName: 1 }).lean();
  res.json({
    success: true,
    data: {
      staff: staff.map((member) => ({
        id: member._id,
        fullName: member.fullName,
        gucEmail: member.gucEmail,
        role: member.role,
        isActive: member.isActive !== false,
        inAdvisingSystem: member.role === "Advisor" ? member.inAdvisingSystem === true : null,
      })),
      total: staff.length,
    },
    error: null,
  });
}

// GET /api/users/:id — req 9 — Open one student from the search/filter results.
// Coordinator/Administrator may open any student. An Advisor may open only advising students (req 53).
async function getStudentDetail(req, res) {
  if (!req.user) throw httpError(401, "Not logged in");
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid student id");

  const student = await User.findOne({ _id: id, role: { $in: STUDENT_ROLES } })
    .select("-password -passwordResetOTP")
    .populate("assignedAdvisor", "fullName gucEmail")
    .populate("advisorHistory.advisor", "fullName gucEmail")
    .lean();
  if (!student) throw httpError(404, "Student not found");
  if (req.user.role === "Advisor" && student.role !== "AdvisingStudent") {
    throw httpError(403, "Advisors can open advising students only");
  }

  const workflow = (await WorkflowStatusService.computeForStudents([student])).get(String(student._id));
  const detail = {
    ...studentRow(student, workflow),
    faculty: student.faculty || null,
    gpa: student.gpa ?? null,
    completedHours: student.completedHours ?? null,
    advisingReason: student.advisingReason || null,
    createdAt: student.createdAt,
    // req 14 follow-up: so the Assign-advisor page's history table has data on
    // page open, not only after the coordinator makes a change this visit.
    advisorHistory: (student.advisorHistory || []).map((entry) => ({
      advisor: entry.advisor ? { id: entry.advisor._id, fullName: entry.advisor.fullName, gucEmail: entry.advisor.gucEmail } : null,
      assignedAt: entry.assignedAt,
      unassignedAt: entry.unassignedAt || null,
    })),
  };
  res.json({ success: true, data: detail, error: null });
}

// GET /api/users/:id/advising-summary — req 59 — An advising student's advising reason, system-calculated
// credit-hour allowance, schedule status and bachelor-project eligibility. All of it is computed on read.
async function getAdvisingSummary(req, res) {
  if (!req.user) throw httpError(401, "Not logged in");
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid student id");

  const student = await User.findOne({ _id: id, role: { $in: STUDENT_ROLES } })
    .select("fullName studentId role major currentSemester academicStanding gpa completedHours advisingReason updatedAt")
    .lean();
  if (!student) throw httpError(404, "Student not found");
  if (student.role !== "AdvisingStudent") throw httpError(400, "This summary exists for advising students only");

  const workflow = (await WorkflowStatusService.computeForStudents([student])).get(String(student._id));
  const allowance = CreditHoursService.allowanceFor(student);

  let bachelorProject = null;
  if (MAJORS.includes(student.major)) {
    const [catalogue, results] = await Promise.all([
      Course.find({ facultyMajor: student.major }).select("courseCode courseName creditHours courseType recommendedSemester").lean(),
      AcademicRecordsService.readResults(student._id),
    ]);
    bachelorProject = BachelorProjectService.checkEligibility({ major: student.major, catalogue, results });
  }

  res.json({
    success: true,
    data: {
      student: {
        id: student._id,
        fullName: student.fullName,
        studentId: student.studentId || null,
        major: student.major || null,
        currentSemester: student.currentSemester ?? null,
        academicStanding: student.academicStanding || null,
        gpa: student.gpa ?? null,
        completedHours: student.completedHours ?? null,
      },
      advisingReason: student.advisingReason || null,
      allowance,
      workflow: {
        status: workflow.status,
        blockingStep: workflow.blockingStep,
        academicTerm: workflow.academicTerm,
        lastUpdate: workflow.lastUpdate,
      },
      // null when the student has no CS/DMET major yet (an undeclared major has no curriculum to check).
      bachelorProject,
    },
    error: null,
  });
}

// PATCH /api/users/:id/status — req 10 — Activate/deactivate a user (Administrator).
async function setActiveStatus(req, res) {
  if (!req.user) throw httpError(401, "Not logged in");
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid User id");

  if (typeof req.body?.isActive !== "boolean") {
    throw httpError(400, "Invalid isActive value");
  }

  const user = await User.findById(id);
  if (!user) throw httpError(404, "User not found");

  const UserIdString = String(user._id);
  const RequesterIdString = String(req.user._id);

  if (UserIdString === RequesterIdString) {
    throw httpError(400, "You cannot change your own account status");
  }

  if (user.isActive === req.body.isActive) {
    throw httpError(400, `User is already ${req.body.isActive ? "active" : "inactive"}`);
  }

  user.isActive = req.body.isActive;
  await user.save();

  res.status(200).json({
    success: true,
    data: {
      user: {
        id: user._id,
        fullName: user.fullName,
        gucEmail: user.gucEmail,
        isActive: user.isActive,
      },
    },
    error: null,
  });
}

// Shared by lookupAdvisor and addAdvisor so both accept and reject exactly the same emails.
async function findAdvisorByEmail(rawEmail) {
  if (typeof rawEmail !== "string" || rawEmail.trim() === "") {
    throw httpError(400, "Advisor email is required");
  }
  const gucEmail = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@guc\.edu\.eg$/.test(gucEmail)) {
    throw httpError(400, "Advisor email must be a valid @guc.edu.eg address");
  }
  const advisor = await User.findOne({ gucEmail });
  if (!advisor) throw httpError(404, "Advisor not found");
  if (advisor.role !== "Advisor") throw httpError(400, "The supplied email does not belong to an Advisor");
  return advisor;
}

// GET /api/users/advisors/lookup?email= — req 11 — "When a valid email is entered, the advisor's full name is displayed":
// returns the advisor's name and status WITHOUT adding them, so the page can show it before the Coordinator confirms.
async function lookupAdvisor(req, res) {
  const advisor = await findAdvisorByEmail(req.query.email);
  res.json({
    success: true,
    data: {
      id: advisor._id,
      fullName: advisor.fullName,
      gucEmail: advisor.gucEmail,
      inAdvisingSystem: advisor.inAdvisingSystem === true,
      isActive: advisor.isActive !== false,
    },
    error: null,
  });
}

/**
 * POST /api/users/advisors — req 11 — Add an advisor by GUC email.
 * Features: accept a Coordinator's advisor email, validate the existing
 * Advisor account, mark it as part of the advising system, email the advisor
 * (req 13), and return the Advisor's full name and email without exposing
 * credentials or OTP data. Deactivated accounts are refused.
 */
async function addAdvisor(req, res) {
  const advisor = await findAdvisorByEmail(req.body?.email);
  if (advisor.isActive === false) {
    throw httpError(409, "This advisor's account is deactivated. An Administrator must reactivate it first.");
  }
  if (advisor.inAdvisingSystem === true) throw httpError(409, "Advisor is already in the advising system");

  advisor.inAdvisingSystem = true;
  await advisor.save();
  await EmailService.sendAdvisorAddedEmail(advisor.gucEmail, advisor.fullName); // req 13 (never throws)

  res.status(200).json({
    success: true,
    data: {
      advisor: {
        id: advisor._id,
        fullName: advisor.fullName,
        gucEmail: advisor.gucEmail,
        inAdvisingSystem: true,
      },
    },
    error: null,
  });
}

// DELETE /api/users/advisors/:id — req 12 — Remove an advisor; keep their past actions in history.
// Their advising students are left with no advisor (history kept). 200 -> { advisor, unassignedStudents }.
async function removeAdvisor(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw httpError(400, "Invalid advisor id");

  const advisor = await User.findOne({ _id: id, role: "Advisor" })
    .select("fullName gucEmail role isActive inAdvisingSystem")
    .exec();
  if (!advisor) throw httpError(404, "Advisor not found");
  if (advisor.inAdvisingSystem !== true) {
    throw httpError(409, "Advisor is not currently in the advising system");
  }

  // Removal changes current participation only. The User document and all
  // assignment/schedule/request/history records remain in the database.
  advisor.inAdvisingSystem = false;
  await advisor.save();
  // PM decision: the advisor's students now show no advisor (assignedAdvisor null) until a Coordinator assigns a new
  // one (req 14). Their advisorHistory keeps the entry, closed with unassignedAt = now, as a reassignment does.
  const now = new Date();
  const unassigned = await User.updateMany(
    { role: "AdvisingStudent", assignedAdvisor: advisor._id },
    { $set: { assignedAdvisor: null, "advisorHistory.$[open].unassignedAt": now } },
    { arrayFilters: [{ "open.advisor": advisor._id, "open.unassignedAt": null }] }
  );
  await AppointmentService.cancelFutureForHost(
    advisor._id,
    "Your Advisor was removed from the advising system. Please wait for the Coordinator to assign a new Advisor, then book office hours with the new Advisor."
  );
  await EmailService.sendAdvisorRemovedEmail(advisor.gucEmail, advisor.fullName); // req 13

  res.json({
    success: true,
    data: {
      advisor: {
        id: advisor._id,
        fullName: advisor.fullName,
        gucEmail: advisor.gucEmail,
        inAdvisingSystem: false,
      },
      unassignedStudents: unassigned.modifiedCount, // how many students now have no advisor
    },
    error: null,
  });
}

// PATCH /api/users/:studentId/advisor — req 14 — Assign/reassign an advising student's advisor, preserving schedule/request history.
async function assignAdvisor(req, res) {
  const { studentId } = req.params;
  if (!mongoose.isValidObjectId(studentId)) throw httpError(400, "Invalid student id");

  const advisorId = req.body?.advisorId;
  if (typeof advisorId !== "string" || !mongoose.isValidObjectId(advisorId)) {
    throw httpError(400, "advisorId must be a valid Advisor id");
  }

  const [student, advisor] = await Promise.all([
    User.findOne({ _id: studentId, role: "AdvisingStudent" }).exec(),
    User.findOne({ _id: advisorId, role: "Advisor" })
      .select("fullName gucEmail role isActive inAdvisingSystem")
      .exec(),
  ]);

  if (!student) throw httpError(404, "Advising Student not found");
  if (!advisor) throw httpError(404, "Advisor not found");
  if (advisor.isActive === false) throw httpError(409, "Cannot assign a deactivated Advisor");
  if (advisor.inAdvisingSystem !== true) throw httpError(409, "Cannot assign an Advisor outside the advising system");

  const previousAdvisorId = student.assignedAdvisor ? String(student.assignedAdvisor) : null;
  if (previousAdvisorId === String(advisor._id)) {
    throw httpError(409, "This Advisor is already assigned to the Advising Student");
  }

  const previousAdvisorIdForAppointments = previousAdvisorId;

  const now = new Date();
  const history = student.advisorHistory || [];
  if (previousAdvisorId) {
    const openEntry = [...history]
      .reverse()
      .find((entry) => entry.advisor && String(entry.advisor) === previousAdvisorId && !entry.unassignedAt);
    if (openEntry) openEntry.unassignedAt = now;
  }
  history.push({ advisor: advisor._id, assignedAt: now });

  student.assignedAdvisor = advisor._id;
  student.advisorHistory = history;
  await student.save();
  if (previousAdvisorIdForAppointments) {
    await AppointmentService.cancelFutureForStudentAndHost(
      student._id,
      previousAdvisorIdForAppointments,
      `Your Advisor changed to ${advisor.fullName}. The previous Advisor's future appointment was cancelled; please book again with your newly assigned Advisor.`
    );
  }
  await AppointmentService.notifyAdvisorReassigned(student, advisor);
  await NotificationService.notifyAdvisorAssigned(advisor, student.fullName); // req 119
  // Same shape as getStudentDetail's advisorHistory (req 14 follow-up).
  await student.populate("advisorHistory.advisor", "fullName gucEmail");

  res.json({
    success: true,
    data: {
      student: {
        id: student._id,
        studentId: student.studentId,
        fullName: student.fullName,
        gucEmail: student.gucEmail,
        assignedAdvisor: {
          id: advisor._id,
          fullName: advisor.fullName,
          gucEmail: advisor.gucEmail,
        },
      },
      advisorHistory: student.advisorHistory.map((entry) => ({
        advisor: entry.advisor ? { id: entry.advisor._id, fullName: entry.advisor.fullName, gucEmail: entry.advisor.gucEmail } : null,
        assignedAt: entry.assignedAt,
        unassignedAt: entry.unassignedAt || null,
      })),
    },
    error: null,
  });
}

/**
 * GET /api/users/advisors/students — req 50-52 — List, search and filter all Advising Students.
 * Features: include students assigned to every Advisor, not only the caller's
 * students; include identity, academic fields, assigned Advisor, computed
 * workflow status, computed blocking step, and last update time; never expose
 * passwords or OTPs. Opening one student is req 53 (GET /api/users/:id).
 * Query (all optional, combined with AND): search (student ID, name or email, req 51);
 * advisor (an Advisor id, "me" for the caller's own students, or "unassigned"),
 * major, advisingReason, scheduleStatus, pendingRequestType (req 52).
 */
async function listAdvisingStudentsForAdvisor(req, res) {
  const search = param(req, "search");
  const advisor = param(req, "advisor");
  const major = oneOf(param(req, "major"), MAJORS, "major");
  const advisingReason = oneOf(param(req, "advisingReason"), ADVISING_REASONS, "advisingReason");
  const scheduleStatus = oneOf(
    param(req, "scheduleStatus"),
    WorkflowStatusService.ADVISING_STATUSES,
    "scheduleStatus"
  );
  const pendingRequestType = oneOf(
    param(req, "pendingRequestType"),
    PENDING_REQUEST_TYPES,
    "pendingRequestType"
  );

  const query = { role: "AdvisingStudent" };
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    query.$or = [{ studentId: pattern }, { fullName: pattern }, { gucEmail: pattern }];
  }
  if (major) query.major = major;
  if (advisingReason) query.advisingReason = advisingReason;

  if (advisor === "me" || advisor === "mine") query.assignedAdvisor = req.user._id;
  else if (advisor === "unassigned") query.assignedAdvisor = null;
  else if (advisor) {
    if (!mongoose.isValidObjectId(advisor)) throw httpError(400, 'advisor must be an Advisor id, "me", or "unassigned"');
    query.assignedAdvisor = advisor;
  }

  if (pendingRequestType) {
    const studentIds = await findStudentIdsByPendingRequestType(pendingRequestType);
    query._id = { $in: studentIds };
  }

  const students = await User.find(query)
    .select("fullName gucEmail role studentId major currentSemester advisingReason academicStanding assignedAdvisor isActive updatedAt")
    .populate("assignedAdvisor", "fullName gucEmail isActive inAdvisingSystem")
    .sort({ fullName: 1 })
    .lean();

  const [workflow, pendingByStudent] = await Promise.all([
    WorkflowStatusService.computeForStudents(students),
    computePendingRequestTypes(students.map((s) => s._id)),
  ]);
  let rows = students.map((student) => ({
    ...studentRow(student, workflow.get(String(student._id))),
    advisingReason: student.advisingReason || null,
    // req 52 follow-up: which pending-request types apply to this student, as a column, not just a filter.
    pendingRequestTypes: pendingByStudent.get(String(student._id)) || [],
  }));
  if (scheduleStatus) rows = rows.filter((row) => row.workflowStatus === scheduleStatus);

  res.json({
    success: true,
    data: { students: rows, total: rows.length },
    error: null,
  });
}

// GET /api/users/me/wallet — req 89. Reading never changes the wallet.
async function getMyWallet(req, res) {
  if (req.user.role !== "AdvisingStudent") throw httpError(403, "Not authorized");
  // TODO: awaiting tasks 91/102 — payment/refund handlers must maintain
  // User.walletBalance and append WalletTransaction records atomically.
  const transactions = await WalletTransaction.find({ student: req.user._id })
    .select("type amount date balanceAfter relatedSettlement")
    .populate({ path: "relatedSettlement", model: ExtraHoursSettlement, match: { student: req.user._id }, select: "request transactionReference" })
    .sort({ date: -1, _id: -1 })
    .lean();
  res.json({ success: true, data: {
    balance: req.user.walletBalance,
    transactions: transactions.map((entry) => ({
      id: entry._id,
      type: entry.type,
      amount: entry.amount,
      date: entry.date,
      balanceAfter: entry.balanceAfter,
      paymentId: entry.relatedSettlement?._id ?? null,
      requestId: entry.relatedSettlement?.request ?? null,
      transactionReference: entry.relatedSettlement?.transactionReference ?? null,
    })),
  }, error: null });
}

module.exports = {
  getMyWallet,
  getMyProfile,
  listStudents,
  getStudentFilterOptions,
  listAdvisors,
  listStaff,
  getStudentDetail,
  getAdvisingSummary,
  setActiveStatus,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
  assignAdvisor,
  listAdvisingStudentsForAdvisor,
};
