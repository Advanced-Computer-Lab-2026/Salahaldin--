import { api } from './api.js';

/*
 * Password reset with a one-time code (req 2). Both endpoints work without a session.
 *
 * POST /api/auth/password-reset/request                  -> data: null
 *   body: { email }
 *   Always succeeds, even for an unknown or deactivated email, so the page never reveals which accounts exist.
 *   For an active account it emails a 6-digit code that expires after 10 minutes (OtpService).
 *
 * POST /api/auth/password-reset/verify                   -> data: null
 *   body: { email, code: "123456", newPassword }
 *   400 when the code is wrong or expired (one message for both). A used code stops working.
 */
export const passwordResetApi = {
  request: (email, options) => api.post('/auth/password-reset/request', { email }, options),
  verify: (body, options) => api.post('/auth/password-reset/verify', body, options)
};
