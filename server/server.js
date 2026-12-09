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
const { connectDB, disconnectDB } = require("./config/db");
const { startScheduledJobs } = require("./services/ScheduledJobsService");

async function start() {
  await connectDB();
  // Appointments are now limited per host, not per student: remove the old one-per-student index if it is there.
  if (await require("./models/Appointment").dropOnePerStudentIndex()) console.log("Dropped the old one-appointment-per-student index");
  const server = app.listen(config.port, () => {
    console.log(`USMS server listening on port ${config.port}`);
  });
  const scheduledJobs = startScheduledJobs();

  // Ctrl+C (SIGINT) or a nodemon restart / host stop (SIGTERM): stop taking
  // requests, close the Mongo connection, then exit.
  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    clearInterval(scheduledJobs);
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((err) => {
  console.error("Failed to start the server:", err);
  process.exit(1);
});
