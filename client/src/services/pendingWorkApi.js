import { api } from './api.js';

// req 122: the Coordinator's pending-work dashboard. GET /api/pendingWork (Coordinator) ->
//   { academicTerm, generatedAt, students: [Row], groups: { byStudentType, byRequestType, byAdvisor, swaps },
//     requestTypes, statuses }. Everything is computed by the server from completed actions; nothing is editable.
export const pendingWorkApi = {
  get: (options) => api.get('/pendingWork', options)
};
