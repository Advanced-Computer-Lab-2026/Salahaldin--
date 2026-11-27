import { api } from './api.js';

export const coursesApi = {
  list: (options) => api.get('/courses', options),
  detail: (id, options) => api.get(`/courses/${id}`, options),
  create: (body, options) => api.post('/courses', body, options),
  update: (id, body, options) => api.patch(`/courses/${id}`, body, options),
  remove: (id, options) => api.delete(`/courses/${id}`, options),
  usage: (id, options) => api.get(`/courses/${id}/usage`, options),
  importCsv: (csv, options) => api.post('/courses/import', { csv }, options)
};
