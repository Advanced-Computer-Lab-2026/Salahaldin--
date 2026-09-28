/**
 * controllers/AuthController.js
 *
 * Request handlers for the `auth` resource: Login, logout, password reset
 * via plaintext OTP (req 1-3). Each handler is wired to its method, path and
 * role guard in routes/AuthRoutes.js, mounted at /api/auth.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/auth/login — req 1 — Check email/password against User, start a session.
async function login(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/auth/logout — req 3 — Destroy the session.
async function logout(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/auth/password-reset/request — req 2 — Generate a plaintext OTP, email it, store it with an expiry on the User doc.
async function requestPasswordReset(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/auth/password-reset/verify — req 2 — Check the submitted OTP + expiry, then set the new password.
async function verifyPasswordReset(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  login,
  logout,
  requestPasswordReset,
  verifyPasswordReset,
};
