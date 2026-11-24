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

/*
 * Exit-exam requests (req 108, 109, 115). Routes: server/routes/ExitExamRequestsRoutes.js.
 *
 * req 108 (Advisor): eligibility(studentId), create({ studentId, courseId, justification }).
 * req 109 (Coordinator):
 *   list(params)   GET /exitExamRequests?search=&status=&advisor=&submittedFrom=&submittedTo=
 *                  -> { requests: [Request], total, filtered }, newest first
 *   detail(id)     GET /exitExamRequests/:id -> Request + { placement: { terms: [{ id, season, year, offered }],
 *                  missingSeasons, offeredInNextTerms } }
 *   decide(id, { decision: 'Approved' | 'Rejected', responseNote }) -> Request. 409 when already decided.
 * req 115 (Advising Student): mine() -> { requests: [Request] }, the requests sent for me, newest first.
 *
 * Request: { id, student?, course, advisor, justification, status, submittedAt, responseNote, respondedBy, respondedAt }
 */
export const exitExamsApi = {
  eligibility: (studentId, options) => api.get(`/exitExamRequests/eligibility/${studentId}`, options),
  create: (body, options) => api.post('/exitExamRequests', body, options),
  list: (params, options) => api.get(`/exitExamRequests${toQuery(params)}`, options),
  detail: (id, options) => api.get(`/exitExamRequests/${encodeURIComponent(id)}`, options),
  decide: (id, body, options) => api.post(`/exitExamRequests/${encodeURIComponent(id)}/decide`, body, options),
  mine: (options) => api.get('/exitExamRequests/mine', options)
};
