/**
 * config/db.js
 *
 * Owns the one Mongoose connection used by the whole server. server.js calls
 * connectDB() exactly once at startup (the seed script, a separate process,
 * calls it too); nothing else should call mongoose.connect().
 *
 * connectDB() fails fast (10 s) when Atlas can't be reached, so a wrong URI
 * or an IP missing from Atlas Network Access shows up as a clear error
 * instead of queries hanging later. A failure rejects, and server.js
 * decides to exit. After a successful connect, Mongoose reconnects on its
 * own; the listeners below only log what happens. disconnectDB() is used by
 * the seed script and by server.js on shutdown.
 *
 * Never log config.mongoUri: it contains the database password.
 */

const mongoose = require("mongoose");
const config = require("./index");

mongoose.connection.on("disconnected", () => console.warn("MongoDB disconnected"));
mongoose.connection.on("reconnected", () => console.log("MongoDB reconnected"));
mongoose.connection.on("error", (err) => console.error("MongoDB connection error:", err.message));

async function connectDB() {
  const conn = await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
  console.log(`MongoDB connected: ${conn.connection.host} / ${conn.connection.name}`);
  return conn;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
