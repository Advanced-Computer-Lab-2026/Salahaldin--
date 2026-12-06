/**
 * HTTP handlers for recurring office hours and appointment requests.
 * Business rules live in OfficeHoursService and AppointmentService.
 */

const AppointmentService = require("../services/AppointmentService");
const OfficeHoursService = require("../services/OfficeHoursService");

function send(res, data, status = 200) {
  return res.status(status).json({ success: true, data, error: null });
}

async function appointmentAction(action) {
  try {
    return await action();
  } catch (error) {
    if (error?.name === "VersionError") {
      throw Object.assign(new Error("This appointment was just changed. Reload and try again."), { statusCode: 409 });
    }
    throw error;
  }
}

async function listEligibleHosts(req, res) {
  return send(res, await AppointmentService.getEligibleHosts(req.user));
}

async function getAvailability(req, res) {
  const { hostId, from, to } = req.query;
  const eligible = await AppointmentService.getEligibleHosts(req.user);
  if (!eligible.some((host) => String(host.id) === String(hostId))) {
    return res.status(404).json({ success: false, data: null, error: "That host is not available for your account." });
  }
  return send(res, await OfficeHoursService.getAvailability(hostId, from, to));
}

async function getMine(req, res) {
  return send(res, await AppointmentService.getMine(req.user));
}

async function getMyOfficeHours(req, res) {
  return send(res, await OfficeHoursService.getMine(req.user._id));
}

async function setMyOfficeHours(req, res) {
  const previous = await OfficeHoursService.getMine(req.user._id);
  const updated = await OfficeHoursService.setMine(req.user._id, req.body);
  let updatedAppointmentLocations = 0;
  if (previous && previous.officeLocation !== updated.officeLocation) {
    updatedAppointmentLocations = await appointmentAction(() => AppointmentService.updateOfficeLocationForHost(req.user._id, updated.officeLocation));
  }
  return send(res, { ...updated, updatedAppointmentLocations }, 200);
}

async function blockMyDate(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.blockHostDate(req.user, req.body?.date, req.body?.message)));
}

async function unblockMyDate(req, res) {
  return send(res, await AppointmentService.unblockHostDate(req.user, req.params.date));
}

async function create(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.requestAppointment(req.user, req.body)), 201);
}

async function reschedulePending(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.reschedulePending(req.user, req.params.id, req.body)));
}

async function withdrawPending(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.withdrawPending(req.user, req.params.id, req.body?.message)));
}

async function decideBooking(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.decideBooking(req.user, req.params.id, req.body)));
}

async function requestCancellation(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.requestCancellation(req.user, req.params.id, req.body)));
}

async function decideCancellation(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.decideCancellation(req.user, req.params.id, req.body)));
}

async function cancel(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.cancelAppointmentByHost(req.user, req.params.id, req.body)));
}

async function rescheduleApproved(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.rescheduleApprovedByHost(req.user, req.params.id, req.body)));
}

async function setOutcome(req, res) {
  return send(res, await appointmentAction(() => AppointmentService.setOutcome(req.user, req.params.id, req.body?.outcome)));
}

module.exports = {
  listEligibleHosts,
  getAvailability,
  getMine,
  getMyOfficeHours,
  setMyOfficeHours,
  blockMyDate,
  unblockMyDate,
  create,
  reschedulePending,
  withdrawPending,
  decideBooking,
  requestCancellation,
  decideCancellation,
  cancel,
  rescheduleApproved,
  setOutcome,
};
