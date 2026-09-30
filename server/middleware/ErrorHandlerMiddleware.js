/**
 * middleware/ErrorHandlerMiddleware.js
 *
 * Centralized error handler, mounted last in app.js after every route. The
 * only place a thrown error becomes an HTTP response — controllers throw and
 * never catch locally (HANDOVER Decision 5). Express 5 forwards errors
 * thrown in async handlers here on its own, so controllers need no try/catch
 * or wrapper. To send a status other than 500, throw an error with a
 * statusCode property.
 *
 * Deliverable: log the error, pick a status code (err.statusCode || 500),
 * and respond with { success: false, data: null, error: err.message }. The
 * response is wired below; logging is still TODO.
 */

// Express only treats a middleware as an error handler if it declares all four
// arguments, so `next` stays even though it is unused.
function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error(err);
  } else {
    console.warn(`[${statusCode}] ${req.method} ${req.originalUrl} — ${err.message}`);
  }
  res.status(statusCode).json({ success: false, data: null, error: err.message });
}

module.exports = { errorHandler };
