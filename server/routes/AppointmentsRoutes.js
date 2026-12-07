/**
 * API for recurring Advisor/Coordinator/Instructor office hours and one-to-one student appointments.
 * Mounted at /api/appointments.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const { authorize } = require("../middleware/AuthorizeMiddleware");
const controller = require("../controllers/AppointmentsController");

const router = express.Router();
const STUDENTS = ["NormalStudent", "AdvisingStudent"];
const HOSTS = ["Advisor", "Coordinator", "Instructor"]; // an Instructor hosts the students they teach this term

router.use(authenticate);

router.get("/hosts", authorize(...STUDENTS), controller.listEligibleHosts);
router.get("/availability", authorize(...STUDENTS), controller.getAvailability);
router.get("/mine", authorize(...STUDENTS, ...HOSTS), controller.getMine);
router.get("/office-hours/mine", authorize(...HOSTS), controller.getMyOfficeHours);
router.put("/office-hours/mine", authorize(...HOSTS), controller.setMyOfficeHours);
router.post("/office-hours/mine/blocked-dates", authorize(...HOSTS), controller.blockMyDate);
router.delete("/office-hours/mine/blocked-dates/:date", authorize(...HOSTS), controller.unblockMyDate);

router.post("/", authorize(...STUDENTS), controller.create);
router.patch("/:id/pending-reschedule", authorize(...STUDENTS), controller.reschedulePending);
router.post("/:id/withdraw", authorize(...STUDENTS), controller.withdrawPending);
router.post("/:id/cancellation-request", authorize(...STUDENTS), controller.requestCancellation);
router.post("/:id/decision", authorize(...HOSTS), controller.decideBooking);
router.post("/:id/cancellation-decision", authorize(...HOSTS), controller.decideCancellation);
router.post("/:id/cancel", authorize(...HOSTS), controller.cancel);
router.patch("/:id/reschedule", authorize(...HOSTS), controller.rescheduleApproved);
router.patch("/:id/outcome", authorize(...HOSTS), controller.setOutcome);

module.exports = router;
