import { api } from './api.js';

/*
 * Account status (req 10). Administrator only.
 *
 * PATCH /api/users/:id/status                            -> { user: { id, fullName, gucEmail, isActive } }
 *   body: { isActive: true | false }
 *   Only flips the account's isActive flag: the user's academic, scheduling and audit history is kept.
 *   A deactivated user cannot log in or reset their password, and an open session ends on its next request.
 *   400 when the value is already set or the Administrator targets their own account; 404 for an unknown id.
 */
export const accountsApi = {
  staff: (options) => api.get('/users/staff', options),
  setActive: (id, isActive, options) => api.patch(`/users/${id}/status`, { isActive }, options)
};
