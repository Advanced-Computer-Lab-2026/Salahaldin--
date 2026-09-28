/**
 * routes/AuthRoutes.js
 *
 * Express router for the `auth` resource: Login, logout, password reset via
 * plaintext OTP (req 1-3). Mounted at /api/auth by index.js.
 *
 * Unlike the other 18 routers, this one does NOT call
 * router.use(authenticate). There is no sign-up (req 1), so login and both
 * password-reset steps must work without a session; only /logout is
 * session-guarded. This exception to HANDOVER §4/§7 ("every route requires a
 * logged-in session") was agreed when the skeleton was generated.
 *
 * Deliverable: keep this file as the one list of the resource's endpoints.
 * When an endpoint is added or changed, update its line here, the matching
 * stub comment in the controller and the Postman collection together. Keep
 * literal paths (e.g. /mine) above parameterised ones (/:id), because
 * Express matches routes in declaration order.
 */

const express = require("express");
const { authenticate } = require("../middleware/AuthenticateMiddleware");
const controller = require("../controllers/AuthController");

const router = express.Router();

router.post("/login", controller.login); // req 1 — Check email/password against User, start a session.
router.post("/logout", authenticate, controller.logout); // req 3 — Destroy the session.
router.post("/password-reset/request", controller.requestPasswordReset); // req 2 — Generate a plaintext OTP, email it, store it with an expiry on the User doc.
router.post("/password-reset/verify", controller.verifyPasswordReset); // req 2 — Check the submitted OTP + expiry, then set the new password.

module.exports = router;
