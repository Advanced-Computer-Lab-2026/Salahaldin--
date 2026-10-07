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

// An advisor outside the advising system (removed with req 12, or never added with req 11) can't use the app:
// their account stays (their past actions keep their name), but login is refused and old sessions end.
const isOutsideAdvisingSystem = (user) => user.role === "Advisor" && user.inAdvisingSystem !== true;
const REMOVED_ADVISOR_MESSAGE = "This advisor account is not in the advising system. Ask the Coordinator to add it back.";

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
  // Removed from the advising system while logged in: end the session.
  if (isOutsideAdvisingSystem(user)) {
    return req.session.destroy(() => {
      res.status(401).json({ success: false, data: null, error: REMOVED_ADVISOR_MESSAGE });
    });
  }

  req.user = user;
  next();
}

module.exports = { authenticate, isOutsideAdvisingSystem, REMOVED_ADVISOR_MESSAGE };
