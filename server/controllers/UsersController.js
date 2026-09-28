/**
 * controllers/UsersController.js
 *
 * Request handlers for the `users` resource: Profiles, the Coordinator/Admin
 * student directory, and advisor management (req 4, 6-15, 50-53). Each
 * handler is wired to its method, path and role guard in
 * routes/UsersRoutes.js, mounted at /api/users.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// GET /api/users/me — req 4 — Return the fields applicable to the caller's own role.
async function getMyProfile(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/users — req 6,7,8,9 — List/search/filter all students (Coordinator/Administrator). Query params: search, plus one per filterable field.
async function listStudents(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/users/:id — req 9 — Open one student from the search/filter results.
async function getStudentDetail(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/users/:id/status — req 10 — Activate/deactivate a user (Administrator).
async function setActiveStatus(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/users/advisors — req 11 — Add an advisor by GUC email.
async function addAdvisor(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/users/advisors/:id — req 12 — Remove an advisor; keep their past actions in history.
async function removeAdvisor(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/users/:studentId/advisor — req 14 — Assign/reassign an advising student's advisor, preserving schedule/request history.
async function assignAdvisor(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/users/advisors/students — req 50,51,52,53 — Advisor's list/search/filter of ALL advising students (not just their own).
async function listAdvisingStudentsForAdvisor(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  getMyProfile,
  listStudents,
  getStudentDetail,
  setActiveStatus,
  addAdvisor,
  removeAdvisor,
  assignAdvisor,
  listAdvisingStudentsForAdvisor,
};
