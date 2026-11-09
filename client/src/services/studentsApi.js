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
  // req 59: advising reason, credit-hour allowance, schedule status and bachelor-project eligibility (advising students only).
  advisingSummary: (id, options) => api.get(`/users/${id}/advising-summary`, options),
  filterOptions: (options) => api.get('/users/studentFilters', options)
};
