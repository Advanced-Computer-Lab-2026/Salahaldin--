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

const User = require("../models/User");
const { isOutsideAdvisingSystem, REMOVED_ADVISOR_MESSAGE } = require("../middleware/AuthenticateMiddleware");
const otpservice = require("../services/OtpService");
const emailservice = require("../services/EmailService");

// The email as typed, lower-cased and trimmed. Anything but text (a number, an array, an object such as {"$gt": ""})
// counts as missing, so it is answered 400 and never reaches a database query.
const readEmail = (value) => (typeof value === "string" ? value.toLowerCase().trim() : "");

// POST /api/auth/login — req 1 — Check email/password against User, start a session.
async function login(req, res) {
  const gucEmail = readEmail(req.body?.email);
  const password = req.body?.password;
  if (!gucEmail || typeof password !== "string" || !password) {
    const err = new Error("Email and password are required");
    err.statusCode = 400;
    throw err;
  }
  const user = await User.findOne({ gucEmail });
  if (!user || user.password !== password) {
    const err = new Error("Invalid email or password");
    err.statusCode = 401;
    throw err;
  }
  if (!user.isActive) {
    const err = new Error("Account is inactive");
    err.statusCode = 403;
    throw err;
  }
  // An advisor removed from the advising system (req 12), or not added to it yet (req 11), can't sign in.
  if (isOutsideAdvisingSystem(user)) {
    const err = new Error(REMOVED_ADVISOR_MESSAGE);
    err.statusCode = 403;
    throw err;
  }
  await new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
  req.session.userId = user._id;
  return res.json({ success: true, data: { userId: user._id }, error: null });
}

// POST /api/auth/logout — req 3 — Destroy the session.
async function logout(req, res) {
  await new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
  res.clearCookie("connect.sid");
  return res.json({ success: true, data: null, error: null });
}

// POST /api/auth/password-reset/request — req 2 — Generate a plaintext OTP, email it, store it with an expiry on the User doc.
async function requestPasswordReset(req, res) {
  const gucEmail = readEmail(req.body?.email);
  if (!gucEmail) {
    const err = new Error("Email is required");
    err.statusCode = 400;
    throw err;
  }
  const user = await User.findOne({ gucEmail });
  if (user && user.isActive) {
    const OTP = otpservice.generateOtp();
    user.passwordResetOTP = OTP;
    await user.save();
    await emailservice.sendOtpEmail(user.gucEmail, OTP.code);
  }
  return res.json({ success: true, data: null, error: null });
}

// POST /api/auth/password-reset/verify — req 2 — Check the submitted OTP + expiry, then set the new password.
async function verifyPasswordReset(req, res) {
  const gucEmail = readEmail(req.body?.email);
  const Otp = req.body?.code;
  if (!gucEmail){
    const err = new Error("Email is Required");
    err.statusCode = 400;
    throw err;
  }
  if (!Otp){
    const err = new Error("Otp is Required");
    err.statusCode = 400;
    throw err;
  }
  const newPassword = req.body?.newPassword;
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    const err = new Error("newPassword is required and must be at least 8 characters");
    err.statusCode = 400;
    throw err;
  }
  const user = await User.findOne({ gucEmail });
  if (!user || !user.isActive || !user.passwordResetOTP || !otpservice.checkOtp(Otp, user.passwordResetOTP)) {
    const err = new Error("Invalid User, Invalid OTP or expired");
    err.statusCode = 400;
    throw err;
  }
  user.password = newPassword;
  user.passwordResetOTP = undefined;
  await user.save();
  return res.json({ success: true, data: null, error: null });
}

module.exports = {
  login,
  logout,
  requestPasswordReset,
  verifyPasswordReset,
};
