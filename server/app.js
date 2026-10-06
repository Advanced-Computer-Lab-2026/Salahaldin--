/**
 * app.js
 *
 * Builds the Express app: session middleware, CORS (allowlist only
 * config.clientOrigin), JSON body parsing, mounts index.js under /api,
 * mounts ErrorHandlerMiddleware.js last. It is exported, not listened on;
 * server.js is the only place that calls listen().
 *
 * Deliverable: wire express-session with a connect-mongo store
 * (config.sessionSecret, config.mongoUri) where the TODO below is, before
 * the /api mount, so AuthenticateMiddleware.js can read req.session.userId.
 * Sessions, not JWT (HANDOVER Decision 3).
 */
const connectMongo = require("connect-mongo");
const express = require("express");
const cors = require("cors");
const session = require("express-session");
const config = require("./config");
const { errorHandler } = require("./middleware/ErrorHandlerMiddleware");

const app = express();

app.use(cors({ origin: config.clientOrigin, credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use(session({secret: config.sessionSecret, store: connectMongo.MongoStore.create({mongoUrl: config.mongoUri}),resave: false, saveUninitialized: false, cookie:{httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24}}));


app.use("/api", require("./index"));

app.use(errorHandler);

module.exports = app;
