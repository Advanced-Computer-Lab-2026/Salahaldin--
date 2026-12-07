import { api } from './api.js';

// Sprint 3: office-hour appointments (server/routes/AppointmentsRoutes.js).
// Hosts are Advisors and Coordinators; students are both student roles.
const id = (value) => encodeURIComponent(value);

export const appointmentsApi = {
  // Everyone: my appointments, newest start first. Students get theirs; hosts get the ones booked with them.
  mine: (options) => api.get('/appointments/mine', options),

  // Students
  hosts: (options) => api.get('/appointments/hosts', options),
  availability: (hostId, from, to, options) =>
    api.get(`/appointments/availability?hostId=${id(hostId)}&from=${id(from)}&to=${id(to)}`, options),
  book: (body, options) => api.post('/appointments', body, options),
  movePending: (appointmentId, body, options) => api.patch(`/appointments/${id(appointmentId)}/pending-reschedule`, body, options),
  withdraw: (appointmentId, message, options) => api.post(`/appointments/${id(appointmentId)}/withdraw`, { message }, options),
  askToCancel: (appointmentId, message, options) => api.post(`/appointments/${id(appointmentId)}/cancellation-request`, { message }, options),

  // Hosts
  officeHours: (options) => api.get('/appointments/office-hours/mine', options),
  saveOfficeHours: (body, options) => api.put('/appointments/office-hours/mine', body, options),
  blockDate: (date, message, options) => api.post('/appointments/office-hours/mine/blocked-dates', { date, message }, options),
  unblockDate: (date, options) => api.delete(`/appointments/office-hours/mine/blocked-dates/${id(date)}`, options),
  decide: (appointmentId, decision, message, options) => api.post(`/appointments/${id(appointmentId)}/decision`, { decision, message }, options),
  decideCancellation: (appointmentId, decision, message, options) =>
    api.post(`/appointments/${id(appointmentId)}/cancellation-decision`, { decision, message }, options),
  cancel: (appointmentId, message, options) => api.post(`/appointments/${id(appointmentId)}/cancel`, { message }, options),
  reschedule: (appointmentId, startAt, message, options) => api.patch(`/appointments/${id(appointmentId)}/reschedule`, { startAt, message }, options),
  outcome: (appointmentId, outcome, options) => api.patch(`/appointments/${id(appointmentId)}/outcome`, { outcome }, options)
};
