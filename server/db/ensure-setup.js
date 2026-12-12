/* =====================================================================
   ensure-setup.js — used by `npm run start:hosted` (Render and other hosts
   without a shell). If the database has no tables yet, it runs the setup
   (db/seed.js) once. If the data is already there, it changes nothing, so
   requests saved by users are kept across restarts.
   ===================================================================== */
"use strict";
const path = require("path");
const { spawnSync } = require("child_process");
const mysql = require("mysql2/promise");
const { ENV } = require("../src/config");

(async function () {
  const c = await mysql.createConnection(Object.assign({}, ENV.db, { database: undefined }));
  const [rows] = await c.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ? AND table_name = 'users'", [ENV.db.database]);
  await c.end();
  if (rows[0].n > 0) { console.log("Database already set up — keeping the saved data."); return; }
  console.log("First start: creating the tables and sample data…");
  const r = spawnSync(process.execPath, [path.join(__dirname, "seed.js")], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status || 1);
})().catch(e => { console.error("Cannot reach the database:", e.message); process.exit(1); });
