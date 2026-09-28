/**
 * controllers/CourseOfferingsController.js
 *
 * Request handlers for the `courseOfferings` resource: Course offerings +
 * their lecture/tutorial/lab slots (req 22-27). Each handler is wired to its
 * method, path and role guard in routes/CourseOfferingsRoutes.js, mounted at
 * /api/courseOfferings.
 *
 * Deliverable: replace each 501 stub with its real handler. Validate input
 * and check permissions inline (there is no separate validation middleware),
 * and call services/ or the models for anything non-trivial. Handlers throw
 * on failure and never catch locally, because ErrorHandlerMiddleware.js is
 * the only place an error becomes an HTTP response. Successful responses use
 * the same envelope: { success: true, data, error: null }.
 */

// POST /api/courseOfferings — req 22 — Create an offering with its slots for one term.
async function createOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/courseOfferings — req 23 — List offerings for a term.
async function listOfferings(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// GET /api/courseOfferings/:id — req 23 — Full offering detail incl. all slots.
async function getOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// POST /api/courseOfferings/duplicate — req 24 — Copy offerings from a source term into a target term as unpublished drafts (never copy enrollment/capacity/history).
async function duplicateOfferings(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/courseOfferings/:id — req 25 — Update an offering or one of its slots; must not create a clash or drop capacity below assignedCount.
async function updateOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// DELETE /api/courseOfferings/:id — req 26 — Delete an offering/slot; blocked while students are assigned.
async function deleteOffering(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

// PATCH /api/courseOfferings/:id/publish — req 27 — Publish/unpublish; blocked if it would invalidate an active/processed schedule.
async function setPublicationStatus(req, res) {
  // TODO: implement — see comment above
  res.status(501).json({ success: false, data: null, error: "Not implemented" });
}

module.exports = {
  createOffering,
  listOfferings,
  getOffering,
  duplicateOfferings,
  updateOffering,
  deleteOffering,
  setPublicationStatus,
};
