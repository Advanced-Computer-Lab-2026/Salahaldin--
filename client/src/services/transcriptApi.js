import { api } from './api.js';

export const transcriptApi = {
  year: (studentId, year, options) => api.get(`/transcripts/${studentId}/${year}`, options),
  download: (studentId, year, options) => api.download(`/transcripts/${studentId}/${year}/download`, options)
};