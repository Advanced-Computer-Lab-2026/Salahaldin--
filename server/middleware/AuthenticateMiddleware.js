/**
 * middleware/AuthenticateMiddleware.js
 *
 * Session guard (express-session, not JWT — HANDOVER Decision 3). Runs
 * before every protected route: each resource router calls
 * router.use(authenticate), and AuthRoutes.js uses it on /logout only. Reads
 * req.session.userId, loads the User, attaches it as req.user, or responds
 * 401.
 *
 * Deliverable: implement the lookup above. Until then this stub calls next()
 * so the 501 controller stubs can be reached from Postman. It does NOT
 * protect anything yet.
 */

const User = require("../models/User");

async function authenticate(req, res, next) {
  // TODO: implement — see comment above
  next();
}

module.exports = { authenticate };
