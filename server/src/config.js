/* =====================================================================
   config.js — settings for the server
   ---------------------------------------------------------------------
   • Secrets and addresses come from .env (never from code).
   • The business rules (SYSTEM_CONFIG) are read from the SAME file the
     browser uses (../../js/config.js), so the front end and the server can
     never disagree. Values in the system_config table (NFR-18) then
     override them when the server starts — see loadRuleOverrides().
   ===================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const ROOT = path.join(__dirname, "..", "..");          // the front-end folder

function loadSharedRules() {
  const src = fs.readFileSync(path.join(ROOT, "js", "config.js"), "utf8");
  const sandbox = { window: { RUNTIME_CONFIG: {} } };
  vm.runInNewContext(src, sandbox, { filename: "js/config.js" });
  return sandbox.window.SYSTEM_CONFIG;
}

const SYS = loadSharedRules();
SYS.notification = { maxAttempts: 4 };                  // SDD: first try + 3 retries

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== "" ? process.env[k] : d);

const ENV = {
  port: Number(env("PORT", 3000)),
  forceHttps: env("FORCE_HTTPS", "false") === "true",
  corsOrigin: env("CORS_ORIGIN", ""),
  db: {
    host: env("DB_HOST", "127.0.0.1"),
    port: Number(env("DB_PORT", 3306)),
    user: env("DB_USER", "root"),
    password: env("DB_PASSWORD", ""),
    database: env("DB_NAME", "maintenance_triage"),
    // Online MySQL hosts (Aiven, etc.) require an encrypted connection: DB_SSL=true.
    // With DB_CA_CERT (the host's CA certificate, PEM text) the server's identity is also checked.
    ssl: env("DB_SSL", "false") === "true"
      ? (env("DB_CA_CERT", "") ? { ca: env("DB_CA_CERT", "").replace(/\\n/g, "\n"), rejectUnauthorized: true } : { rejectUnauthorized: false })
      : undefined
  },
  jwtSecret: env("JWT_SECRET", ""),
  tokenHours: 8,
  smtp: {
    host: env("SMTP_HOST", ""),
    port: Number(env("SMTP_PORT", 587)),
    user: env("SMTP_USER", ""),
    pass: env("SMTP_PASS", ""),
    from: env("MAIL_FROM", "Maintenance <maintenance@example.com>")
  },
  root: ROOT,
  uploads: path.join(__dirname, "..", "uploads")
};

/** Apply rows from the system_config table on top of the shared rules. */
async function loadRuleOverrides(pool) {
  const [rows] = await pool.query("SELECT config_key, config_value FROM system_config");
  const get = (k) => { const r = rows.find(x => x.config_key === k); return r ? r.config_value : undefined; };
  const json = (k) => { const v = get(k); try { return v === undefined ? undefined : JSON.parse(v); } catch (e) { return undefined; } };
  const num = (k) => { const v = Number(get(k)); return Number.isFinite(v) && v > 0 ? v : undefined; };

  if (get("priority.safety_risk_priority")) SYS.priorityRule.safetyRiskPriority = get("priority.safety_risk_priority");
  if (json("priority.urgency_map")) SYS.priorityRule.urgencyToPriority = json("priority.urgency_map");
  if (Array.isArray(json("assignment.active_statuses"))) SYS.assignmentRule.activeStatuses = json("assignment.active_statuses");
  if (num("login.max_failed_attempts")) SYS.login.maxFailedAttempts = num("login.max_failed_attempts");
  if (num("login.lock_minutes")) SYS.login.lockMinutes = num("login.lock_minutes");
  if (num("notification.max_attempts")) SYS.notification.maxAttempts = num("notification.max_attempts");
}

module.exports = { SYS, ENV, loadRuleOverrides };
