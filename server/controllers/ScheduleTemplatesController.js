/**
 * controllers/ScheduleTemplatesController.js
 *
 * Request handlers for the `scheduleTemplates` resource: Standard schedule
 * templates for Normal Students (req 28-30). Each handler is wired to its
 * method, path and role guard in routes/ScheduleTemplatesRoutes.js, mounted
 * at /api/scheduleTemplates.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/scheduleTemplates — req 28 — Create a template for a major+semester+group.
async function createTemplate(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/scheduleTemplates/:id — req 29 — Update a template.
async function updateTemplate(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/scheduleTemplates/:id/assign-students — req 30 — Assign/reassign Normal Students to this group; snapshots the template into NormalStudentSchedule.
async function assignStudentsToGroup(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createTemplate,
  updateTemplate,
  assignStudentsToGroup,
};
