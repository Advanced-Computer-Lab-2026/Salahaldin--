/**
 * config/index.js
 *
 * Single source of truth for every environment variable the server reads.
 * Nothing else in the codebase should call `process.env` directly — import
 * this module instead, so all 6 backend devs read config the same way and
 * a missing/renamed env var fails loudly in one place instead of silently
 * wherever it happens to be used.
 *
 * Deliverable: load `dotenv` here (once, at the top of the app's entry
 * point this module is first required from), validate that required vars
 * are present, and export a plain object, e.g.:
 *   { port, mongoUri, sessionSecret, gmailUser, gmailAppPassword,
 *     googleClientId, googleClientSecret, ... }
 */

require("dotenv").config();

// TODO: validate that the required vars are present and fail loudly if any are missing.
module.exports = {
  port: process.env.PORT,
  clientOrigin: process.env.CLIENT_ORIGIN,
  mongoUri: process.env.MONGO_URI,
  sessionSecret: process.env.SESSION_SECRET,
  gmailUser: process.env.GMAIL_USER,
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI,
};
