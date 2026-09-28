/**
 * middleware/ErrorHandlerMiddleware.js
 *
 * Centralized error handler, mounted last in app.js. The only place a thrown
 * error becomes an HTTP response ({ success: false, data: null, error:
 * err.message }) — controllers throw and never catch locally (HANDOVER
 * Decision 5). Express 5 forwards errors thrown in async handlers here on
 * its own, so controllers need no try/catch or wrapper.
 *
 * Deliverable: map the known error kinds (validation, bad ids, auth, not
 * found, conflicts) to their status codes. Anything unrecognised stays a
 * 500.
 */

// Express only treats a middleware as an error handler if it declares all four
// arguments, so `next` stays even though it is unused.
function errorHandler(err, req, res, next) {
  // TODO: map error kinds to status codes — see comment above
  res.status(err.status || 500).json({ success: false, data: null, error: err.message });
}

module.exports = { errorHandler };
