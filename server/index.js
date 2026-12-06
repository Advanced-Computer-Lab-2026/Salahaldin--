/**
 * index.js
 *
 * Route aggregator: mounts all 20 resource routers under /api/<resourceKey>
 * (camelCase key, exactly as the URLs use it). It lives next to app.js, not
 * inside routes/, which holds only the 20 individual resource router files.
 * app.js mounts this router under /api.
 *
 * Deliverable: add a line here whenever a new resource router is created.
 * Nothing else belongs in this file.
 */

const express = require("express");
const router = express.Router();

router.use("/auth", require("./routes/AuthRoutes"));
router.use("/users", require("./routes/UsersRoutes"));
router.use("/academicTerms", require("./routes/AcademicTermsRoutes"));
router.use("/courses", require("./routes/CoursesRoutes"));
router.use("/courseOfferings", require("./routes/CourseOfferingsRoutes"));
router.use("/scheduleTemplates", require("./routes/ScheduleTemplatesRoutes"));
router.use("/normalSchedules", require("./routes/NormalSchedulesRoutes"));
router.use("/advisingSchedules", require("./routes/AdvisingSchedulesRoutes"));
router.use("/swapRequests", require("./routes/SwapRequestsRoutes"));
router.use("/slotChangeRequests", require("./routes/SlotChangeRequestsRoutes"));
router.use("/mandatoryCourseRemovalRequests", require("./routes/MandatoryCourseRemovalRequestsRoutes"));
router.use("/extraHoursRequests", require("./routes/ExtraHoursRequestsRoutes"));
router.use("/graduationPlans", require("./routes/GraduationPlansRoutes"));
router.use("/exitExamRequests", require("./routes/ExitExamRequestsRoutes"));
router.use("/transcripts", require("./routes/TranscriptsRoutes"));
router.use("/preferences", require("./routes/PreferencesRoutes"));
router.use("/calendarIntegration", require("./routes/CalendarIntegrationRoutes"));
router.use("/notifications", require("./routes/NotificationsRoutes"));
router.use("/activityHistory", require("./routes/ActivityHistoryRoutes"));
router.use("/pendingWork", require("./routes/PendingWorkRoutes")); // req 122
router.use("/friends", require("./routes/FriendsRoutes")); // Sprint 3: friends between students
router.use("/appointments", require("./routes/AppointmentsRoutes")); // Sprint 3: advisor/coordinator office hours
router.use("/instructors", require("./routes/InstructorsRoutes")); // Sprint 3: instructors (schedule, groups, students)
router.use("/rooms", require("./routes/RoomsRoutes")); // Sprint 3: exam rooms (exam timetabling, req TBD)
router.use("/examPeriods", require("./routes/ExamPeriodsRoutes")); // Sprint 3: exam periods and their exams (exam timetabling, req TBD)
router.use("/examSchedules", require("./routes/ExamSchedulesRoutes")); // Sprint 3: a student's own exams (exam timetabling, req TBD)

module.exports = router;
