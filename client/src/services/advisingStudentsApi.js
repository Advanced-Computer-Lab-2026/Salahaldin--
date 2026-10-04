import { api } from './api.js';

export async function fetchAdvisingStudents(filters = {}, options) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([name, value]) => {
    if (value) query.set(name, value);
  });
  const suffix = query.toString() ? `?${query}` : '';
  const data = await api.get(`/users/advisors/students${suffix}`, options);
  if (Array.isArray(data)) return { students: data, total: data.length };
  return { students: data?.students || [], total: data?.total ?? data?.students?.length ?? 0 };
}