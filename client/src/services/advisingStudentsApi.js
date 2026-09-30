import { api } from './api.js';

export async function fetchAdvisingStudents(options) {
  const data = await api.get('/users/advisors/students', options);
  if (Array.isArray(data)) return { students: data, total: data.length };
  return { students: data?.students || [], total: data?.total ?? data?.students?.length ?? 0 };
}