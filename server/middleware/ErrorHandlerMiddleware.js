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

// Two saves of the same document at the same moment: Mongoose refuses the later one (VersionError) so it cannot
// overwrite the first. That is a conflict for the user to retry, not a server fault.
const CONCURRENT_EDIT_MESSAGE = "Someone else changed this record at the same moment. Reload and try again.";

// Express only treats a middleware as an error handler if it declares all four
// arguments, so `next` stays even though it is unused.
function errorHandler(err, req, res, next) {
  if (err?.name === "VersionError" && !err.statusCode) {
    err = Object.assign(new Error(CONCURRENT_EDIT_MESSAGE), { statusCode: 409 });
  }
  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error(err);
  } else {
    console.warn(`[${statusCode}] ${req.method} ${req.originalUrl} — ${err.message}`);
  }
  res.status(statusCode).json({ success: false, data: null, error: err.message });
}

module.exports = { errorHandler };
