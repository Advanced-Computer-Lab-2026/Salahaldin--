/**
 * controllers/PendingWorkController.js
 *
 * Request handler for the `pendingWork` resource: the Coordinator's
 * pending-work dashboard (req 122). Wired in routes/PendingWorkRoutes.js,
 * mounted at /api/pendingWork. The work itself is done in
 * services/PendingWorkService.js, which only reads, never writes.
 */

const PendingWorkService = require("../services/PendingWorkService");

// GET /api/pendingWork — req 122 — Every student's workflow status, blocking step and requests awaiting
// action, grouped by student type, request type and Advisor. Everything is computed when read.
async function getDashboard(req, res) {
  const data = await PendingWorkService.buildDashboard();
  res.json({ success: true, data, error: null });
}

module.exports = { getDashboard };
