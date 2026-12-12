/* =====================================================================
   server.js — starts the web server
   • Serves the same front end (index.html, css/, js/) as the demo, but
     answers js/runtime-config.js with API_MODE "live", so the screens use
     this API and MySQL instead of the in-browser demo data.
   • Only these folders are public. The server folder and .env never are.
   ===================================================================== */
"use strict";
const path = require("path");
const express = require("express");
const multer = require("multer");
const { ENV, SYS, loadRuleOverrides } = require("./config");
const { pool } = require("./db");
const { HttpError } = require("./errors");

if (!ENV.jwtSecret || ENV.jwtSecret.length < 32 || /change-me/.test(ENV.jwtSecret)) {
  console.error("Please set JWT_SECRET in server/.env to a long random value (see .env.example).");
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");
if (ENV.forceHttps) app.set("trust proxy", 1);

// Security headers + HTTPS only (NFR-10)
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)"
  });
  if (ENV.forceHttps) {
    if (!req.secure) return res.redirect(301, "https://" + req.get("host") + req.originalUrl);
    res.set("Strict-Transport-Security", "max-age=15552000");
  }
  next();
});

// Only if the front end is hosted somewhere else.
if (ENV.corsOrigin) {
  app.use("/api", (req, res, next) => {
    res.set({ "Access-Control-Allow-Origin": ENV.corsOrigin, "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS", "Vary": "Origin" });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });
}

app.use(express.json({ limit: "100kb" }));

// The front end in "live" mode
app.get("/js/runtime-config.js", (req, res) => {
  res.type("application/javascript").set("Cache-Control", "no-store")
    .send('window.RUNTIME_CONFIG = { API_MODE: "live", API_BASE_URL: "" };\n');
});
app.get(["/", "/index.html"], (req, res) => res.sendFile(path.join(ENV.root, "index.html")));
app.use("/css", express.static(path.join(ENV.root, "css")));
app.use("/js", express.static(path.join(ENV.root, "js")));
app.use("/uploads", express.static(ENV.uploads, { dotfiles: "deny", index: false }));

app.use("/api", require("./routes"));

// Errors → JSON in the same shape as the demo (SDD 7.4)
app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) {
    // FR-12: every denied attempt is recorded (time, user, role, what was asked for).
    if (err.status === 403) {
      const u = req.user;
      console.warn(`[access denied] ${new Date().toISOString()} user=${u ? u.user_id + " (" + u.role + ")" : "none"} ${req.method} ${req.originalUrl}`);
    }
    return res.status(err.status).json(err.body());
  }
  if (err instanceof multer.MulterError) {
    const msg = err.code === "LIMIT_FILE_SIZE" ? "This photo is too large. Photos must be 5 MB or smaller." : "Please attach one photo only.";
    return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: { message: msg }, fields: { photo: msg } });
  }
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: { message: "The request could not be read." } });
  if (err.type === "entity.too.large") return res.status(413).json({ error: { message: "The data sent is too large." } });
  console.error(err);
  res.status(500).json({ error: { message: "Something went wrong on our side. Please try again — your answers are still here." } });
});
app.use((req, res) => res.status(404).send("Not found"));

(async function start() {
  try {
    await pool.query("SELECT 1");
    await loadRuleOverrides(pool);
  } catch (e) {
    console.error("Cannot connect to MySQL:", e.message, "\nCheck the DB_ settings in server/.env and run “npm run setup” once.");
    process.exit(1);
  }
  app.listen(ENV.port, () => {
    console.log(`Maintenance Triage System running at http://localhost:${ENV.port}`);
    console.log(`Priority rule: safety risk → ${SYS.priorityRule.safetyRiskPriority}. Email: ${ENV.smtp.host ? "SMTP " + ENV.smtp.host : "not configured (notifications are logged only)"}.`);
  });
})();
