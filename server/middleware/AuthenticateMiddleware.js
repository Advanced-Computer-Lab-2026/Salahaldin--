/**
 * middleware/AuthenticateMiddleware.js
 *
 * Session guard (express-session, not JWT — HANDOVER Decision 3). Runs
 * before every protected route: each resource router calls
 * router.use(authenticate), and AuthRoutes.js uses it on /logout only.
 *
 * Deliverable: read req.session.userId; if it's missing, respond 401 in the
 * { success, data, error } envelope; otherwise load that User and attach it
 * as req.user so every controller downstream can rely on it. Until then this
 * stub calls next() so the 501 controller stubs can be reached from Postman.
 * It does NOT protect anything yet.
 */

const User = require("../models/User");

async function authenticate(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ success: false, data: null, error: "Not authenticated" });
  }

  const user = await User.findById(req.session.userId);
  if (!user || !user.isActive) {
    return req.session.destroy(() => {
      res.status(401).json({ success: false, data: null, error: "Not authenticated" });
    });
  }

  req.user = user;
  next();
}

module.exports = { authenticate };
