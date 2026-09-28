/**
 * controllers/TranscriptsController.js
 *
 * Request handlers for the `transcripts` resource: Academic history /
 * transcript (req 54-56). Each handler is wired to its method, path and role
 * guard in routes/TranscriptsRoutes.js, mounted at /api/transcripts.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// GET /api/transcripts/:studentId — req 54 — Completed (from TranscriptEntry) + current (from live schedule) + remaining (catalogue minus completed) — all computed on read.
async function getAcademicHistory(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/transcripts/:studentId/:year — req 55 — One attended academic year's results.
async function getTranscriptForYear(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/transcripts/:studentId/:year/download — req 56 — PDF export.
async function downloadTranscript(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getAcademicHistory,
  getTranscriptForYear,
  downloadTranscript,
};
