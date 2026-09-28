/**
 * controllers/CoursesController.js
 *
 * Request handlers for the `courses` resource: Course catalogue CRUD + CSV
 * import (req 18-21, 128). Each handler is wired to its method, path and
 * role guard in routes/CoursesRoutes.js, mounted at /api/courses.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/courses — req 18 — Create a catalogue course.
async function createCourse(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/courses — req 19 — List/view the catalogue.
async function listCourses(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/courses/:id — req 20 — Update a catalogue course.
async function updateCourse(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/courses/:id — req 21 — Delete a catalogue course.
async function deleteCourse(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/courses/import — req 128 — Validate + bulk upsert courses from a CSV; reject the whole file if any row is invalid.
async function importCoursesCsv(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createCourse,
  listCourses,
  updateCourse,
  deleteCourse,
  importCoursesCsv,
};
