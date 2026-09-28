/**
 * server.js
 *
 * The actual process entry point (npm run dev / npm start): connects to
 * MongoDB through config/db.js, then starts the Express app from app.js
 * listening on config.port.
 *
 * Deliverable: nothing beyond this wiring unless startup needs more steps.
 * The connection itself belongs in config/db.js, and the app setup in
 * app.js.
 */

const app = require("./app");
const config = require("./config");
const { connectDB } = require("./config/db");

async function start() {
  await connectDB();
  app.listen(config.port, () => {
    console.log(`USMS server listening on port ${config.port}`);
  });
}

start().catch((err) => {
  console.error("Failed to start the server:", err);
  process.exit(1);
});
