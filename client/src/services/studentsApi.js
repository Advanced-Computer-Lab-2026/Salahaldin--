import { api } from './api.js';

// Builds ?a=1&b=2 from an object, skipping empty values.
function toQuery(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const studentsApi = {
  list: (params, options) => api.get(`/users${toQuery(params)}`, options),
  detail: (id, options) => api.get(`/users/${id}`, options),
  filterOptions: (options) => api.get('/users/studentFilters', options),
  addAdvisor: (email, options) => api.post('/users/advisors', { email }, options)
};
