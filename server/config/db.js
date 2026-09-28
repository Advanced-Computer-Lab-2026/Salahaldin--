/**
 * config/db.js
 *
 * Owns the one Mongoose connection used by the whole server. server.js calls
 * connectDB() exactly once at startup (the seed script, a separate process,
 * calls it too); nothing else should call mongoose.connect().
 *
 * Deliverable: an async connectDB() that calls mongoose.connect() with
 * config.mongoUri, logs whether it succeeded, and lets a failure reject so
 * server.js decides whether to exit the process.
 */

const mongoose = require("mongoose");
const config = require("./index");

async function connectDB() {
  // TODO: implement — see comment above
}

module.exports = { connectDB };
