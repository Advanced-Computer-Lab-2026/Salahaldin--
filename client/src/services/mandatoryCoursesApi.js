import { api } from './api.js';

export const mandatoryCoursesApi = {
  get: (studentId, options) => api.get(`/transcripts/${studentId}/mandatory-candidates`, options)
};