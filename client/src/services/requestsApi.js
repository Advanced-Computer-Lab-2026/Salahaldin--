import { api } from './api.js';

// Builds ?a=1&b=2 from an object, skipping empty values.
function toQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

// req 65-69: mandatory-course removal requests (Coordinator).
export const removalRequestsApi = {
  list: (params, options) => api.get(`/mandatoryCourseRemovalRequests${toQuery(params)}`, options),
  detail: (id, options) => api.get(`/mandatoryCourseRemovalRequests/${id}`, options),
  decide: (id, body, options) => api.post(`/mandatoryCourseRemovalRequests/${id}/decide`, body, options)
};

export const extraHoursRequestsApi = {
  list: (options) => api.get('/extraHoursRequests', options),
  get: (id, options) => api.get(`/extraHoursRequests/${id}`, options),
  create: (body, options) => api.post('/extraHoursRequests', body, options),
  decide: (id, body, options) => api.post(`/extraHoursRequests/${id}/decide`, body, options),
  withdraw: (id, options) => api.post(`/extraHoursRequests/${id}/withdraw`, {}, options)
};
