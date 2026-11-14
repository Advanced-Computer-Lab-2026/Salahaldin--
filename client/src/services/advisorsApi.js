import { api } from './api.js';

export const advisorsApi = {
  list: (options) => api.get('/users/advisors', options),
  lookup: (gucEmail, options) => api.get(`/users/advisors/lookup?email=${encodeURIComponent(gucEmail)}`, options),
  add: (gucEmail, options) => api.post('/users/advisors', { email: gucEmail }, options),
  remove: (id, options) => api.delete(`/users/advisors/${id}`, options),
  assign: (studentId, advisorId, options) => api.patch(`/users/${studentId}/advisor`, { advisorId }, options)
};