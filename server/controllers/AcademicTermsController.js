/**
 * controllers/AcademicTermsController.js
 *
 * Request handlers for the `academicTerms` resource: Academic term CRUD (req
 * 16-17). Each handler is wired to its method, path and role guard in
 * routes/AcademicTermsRoutes.js, mounted at /api/academicTerms.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/academicTerms — req 16 — Create a term with its registration/advising/deadline dates.
async function createTerm(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/academicTerms — no req # — List terms.
async function listTerms(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/academicTerms/:id — req 17 — Update a term's dates.
async function updateTerm(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createTerm,
  listTerms,
  updateTerm,
};
