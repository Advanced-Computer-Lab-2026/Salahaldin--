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

// req 108, 109, 115: exit-exam requests.
export const exitExamsApi = {
  list: (params, options) => api.get(`/exitExamRequests${toQuery(params)}`, options),
  mine: (options) => api.get('/exitExamRequests/mine', options),
  eligibility: (studentId, options) => api.get(`/exitExamRequests/eligibility/${studentId}`, options),
  create: (body, options) => api.post('/exitExamRequests', body, options),
  detail: (id, options) => api.get(`/exitExamRequests/${id}`, options),
  decide: (id, body, options) => api.post(`/exitExamRequests/${id}/decide`, body, options)
};

// req 110-114: graduation plans.
export const graduationPlansApi = {
  list: (params, options) => api.get(`/graduationPlans${toQuery(params)}`, options),
  mine: (options) => api.get('/graduationPlans/mine', options),
  detail: (id, options) => api.get(`/graduationPlans/${id}`, options),
  decide: (id, body, options) => api.post(`/graduationPlans/${id}/decide`, body, options)
};

// req 122: the Coordinator's pending-work dashboard.
export const pendingWorkApi = {
  get: (options) => api.get('/pendingWork', options)
};
