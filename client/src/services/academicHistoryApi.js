import { api } from './api.js';

export const academicHistoryApi = {
  get: (studentId, options) => api.get(`/transcripts/${studentId}`, options)
};