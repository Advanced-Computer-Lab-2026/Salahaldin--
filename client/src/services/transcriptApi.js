import { api } from './api.js';

export const transcriptApi = {
  years: (studentId, options) => api.get(`/transcripts/${studentId}/years`, options),
  year: (studentId, year, options) => api.get(`/transcripts/${studentId}/${year}`, options),
  download: (studentId, year, options) => api.download(`/transcripts/${studentId}/${year}/download`, options)
};