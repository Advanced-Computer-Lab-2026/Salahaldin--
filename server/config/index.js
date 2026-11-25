/**
 * config/index.js
 *
 * Single source of truth for every environment variable the server reads.
 * Nothing else in the codebase should call `process.env` directly — import
 * this module instead, so all 6 backend devs read config the same way and
 * a missing/renamed env var fails loudly in one place instead of silently
 * wherever it happens to be used.
 *
 * Variables are documented in server/.env.example. MONGO_URI and
 * SESSION_SECRET are required: the server refuses to start without them.
 * PORT and CLIENT_ORIGIN fall back to the local dev defaults. The Gmail and
 * Google variables only print a warning when missing, so the server still
 * runs for anyone who isn't working on email or calendar features.
 */

require("dotenv").config({ quiet: true });

const REQUIRED = ["MONGO_URI", "SESSION_SECRET"];
const OPTIONAL = ["GMAIL_USER", "GMAIL_APP_PASSWORD", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "STRIPE_SECRET_KEY"];

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(
    `Missing required environment variable(s): ${missing.join(", ")}. ` +
      "Add them to server/.env (see server/.env.example)."
  );
}

const missingOptional = OPTIONAL.filter((name) => !process.env[name]);
if (missingOptional.length > 0) {
  console.warn(`[config] Not set (features that need them won't work): ${missingOptional.join(", ")}`);
}

module.exports = {
  port: Number(process.env.PORT) || 5000,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  mongoUri: process.env.MONGO_URI,
  sessionSecret: process.env.SESSION_SECRET,
  gmailUser: process.env.GMAIL_USER,
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY, // req 91/93: a TEST key (sk_test_...) only
  // This server's own address, where the payment gateway sends the student back to.
  apiPublicUrl: (process.env.API_PUBLIC_URL || `http://localhost:${Number(process.env.PORT) || 5000}`).replace(/\/+$/, ""),
};
