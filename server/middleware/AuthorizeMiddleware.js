/**
 * middleware/AuthorizeMiddleware.js
 *
 * Role-guard factory: authorize("Advisor", "Coordinator") returns middleware
 * that only lets those roles through. It must run AFTER
 * AuthenticateMiddleware.js, because it reads req.user.role.
 *
 * Role values match User.role: "NormalStudent", "AdvisingStudent",
 * "Advisor", "Coordinator", "Administrator". Route files pass the roles the
 * Requirements sheet lists for each endpoint's req # (its "As a" column).
 *
 * Deliverable: return a middleware that checks req.user.role against
 * allowedRoles and responds 403 in the { success, data, error } envelope
 * when it doesn't match. Until then this stub lets every request through.
 */

function authorize(...allowedRoles) {
  return function authorizeRole(req, res, next) {
    // TODO: implement — see comment above
    next();
  };
}

module.exports = { authorize };
