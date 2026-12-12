/* =====================================================================
   seed.js — `npm run setup`
   1. Creates the database and tables from db/schema.sql (drops old ones!).
   2. Loads the same sample people and requests as the browser demo
      (../js/mock-data.js). Passwords are stored as bcrypt hashes.
   3. Replays every sample request through the REAL server modules, with
      the clock moved back in time, so history, assignments and
      notifications are exactly what the system would have produced.
      No emails are sent while seeding.
   ===================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const mysql = require("mysql2/promise");
const { ENV } = require("../src/config");

async function main() {
  // 1 — schema
  console.log("Creating the database and tables…");
  const admin = await mysql.createConnection(Object.assign({}, ENV.db, { database: undefined, multipleStatements: true, timezone: "Z" }));
  let schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  if (ENV.db.database !== "maintenance_triage") schema = schema.replace(/maintenance_triage/g, ENV.db.database);
  await admin.query(schema);
  await admin.end();

  // Modules are loaded after the database exists.
  const { pool, withTx, q } = require("../src/db");
  const Clock = require("../src/clock");
  const { hashPassword } = require("../src/modules/authentication");
  const RequestManagement = require("../src/modules/requestManagement");
  const TechnicianAssignment = require("../src/modules/technicianAssignment");
  const StatusTracking = require("../src/modules/statusTracking");
  const Replacement = require("../src/modules/replacement");
  const Reviews = require("../src/modules/reviews");
  const Cancellation = require("../src/modules/cancellation");

  // 2 — sample data from the front end
  const sandbox = { window: {}, encodeURIComponent };
  vm.runInNewContext(fs.readFileSync(path.join(ENV.root, "js", "mock-data.js"), "utf8"), sandbox);
  const S = sandbox.window.MOCK_SEED;
  const now = Date.now();
  const created = new Date(now - 60 * 24 * 3600e3);

  console.log("Adding users (passwords are bcrypt-hashed)…");
  const hash = await hashPassword(S.DEMO_PASSWORD);
  for (const u of S.users) {
    await q(pool, `INSERT INTO users (user_id, username, password_hash, email, role, is_active, created_at, full_name, unit)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`, [u.id, u.username, hash, u.email, u.role, created, u.fullName, u.unit || null]);
  }
  for (const c of S.categories) {
    await q(pool, "INSERT INTO categories (category_id, category_name, icon, hint, manager_assigns) VALUES (?, ?, ?, ?, ?)",
      [c.id, c.name, c.icon, c.hint || null, !!c.managerAssigns]);
  }
  for (const p of S.technicianProfiles) {
    await q(pool, "INSERT INTO technician_profiles (technician_id, category_id) VALUES (?, ?)", [p.technicianId, p.categoryId]);
  }

  // Sample photos → files in uploads/samples (only the path goes in MySQL)
  const dir = path.join(ENV.uploads, "samples");
  fs.mkdirSync(dir, { recursive: true });
  for (const [key, dataUrl] of Object.entries(S.photos)) {
    fs.writeFileSync(path.join(dir, key + ".svg"), decodeURIComponent(dataUrl.slice(dataUrl.indexOf(",") + 1)));
  }

  // 3 — replay the sample requests in time order
  console.log("Replaying the sample requests through the real modules…");
  const HOUR = 3600e3, MIN = 60e3, events = [];
  S.requests.forEach(r => {
    const t0 = now - r.ago * HOUR;
    events.push({ t: t0, type: "create", r });
    if (r.tech) events.push({ t: t0 + r.assignAfter * MIN, type: "assign", r });
    if (r.startAfter) events.push({ t: t0 + r.startAfter * HOUR, type: "start", r });
    if (r.replace) events.push({ t: t0 + r.replace.after * HOUR, type: "replace", r });
    if (r.resolveAfter) events.push({ t: t0 + r.resolveAfter * HOUR, type: "resolve", r });
    if (r.review) events.push({ t: t0 + (r.resolveAfter + r.review.after) * HOUR, type: "review", r });
    if (r.cancel) events.push({ t: t0 + r.cancel.after * HOUR, type: "cancel", r });
  });
  events.sort((a, b) => a.t - b.t);

  for (const ev of events) {
    Clock.offset = ev.t;
    const r = ev.r, tenant = { user_id: r.tenant };
    await withTx(async (tx) => {
      if (ev.type === "create") {
        await RequestManagement.insert(tx, {
          id: r.id, tenantId: r.tenant, categoryId: r.cat, description: r.desc, location: r.loc,
          urgency: r.urgency, safetyRisk: r.safety,
          photoPath: r.photo ? "samples/" + r.photo + ".svg" : null, photoName: r.photo ? r.photo + ".svg" : null,
          accessTime: (r.access && r.access.time) || "Any time", entryPermission: !!(r.access && r.access.enter),
          accessNote: (r.access && r.access.note) || ""
        });
      } else if (ev.type === "assign") await TechnicianAssignment.assign(tx, r.id, r.tech, r.byManager ? 301 : null);
      else if (ev.type === "start") await StatusTracking.apply(tx, r.id, "In Progress", r.tech);
      else if (ev.type === "replace") await Replacement.report(tx, r.id, r.tech, r.replace.item, r.replace.note);
      else if (ev.type === "resolve") await StatusTracking.apply(tx, r.id, "Resolved", r.tech, r.outcome || "Repaired");
      else if (ev.type === "review") await Reviews.create(tx, tenant, r.id, r.review.rating, r.review.comment);
      else if (ev.type === "cancel") await Cancellation.cancel(tx, tenant, r.id, r.cancel.reason, r.cancel.note);
    }, { silent: true });
  }
  Clock.offset = null;

  // Older notifications count as read; the last 30 hours stay "new".
  await q(pool, "UPDATE notification_log SET is_read = (created_at < ?)", [new Date(now - 30 * HOUR)]);

  const [[c]] = await pool.query("SELECT (SELECT COUNT(*) FROM maintenance_requests) AS req, (SELECT COUNT(*) FROM notification_log) AS notes");
  console.log(`Done: ${S.users.length} users, ${c.req} requests, ${c.notes} notifications. Everyone's password is "${S.DEMO_PASSWORD}".`);
  await pool.end();
}

main().catch(e => { console.error("Setup failed:", e.message); process.exit(1); });
