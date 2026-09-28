/**
 * config/db.js
 *
 * Owns the one Mongoose connection for the whole server. server.js (and the
 * seed script) call connectDB() once at startup; nothing else should call
 * mongoose.connect().
 *
 * Deliverable: connect to config.mongoUri with mongoose.connect() and let a
 * failed connection reject, so server.js exits instead of running without a
 * database.
 */

const mongoose = require("mongoose");
const config = require("./index");

async function connectDB() {
  // TODO: implement — see comment above
}

module.exports = { connectDB };
