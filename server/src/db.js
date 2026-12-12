/* =====================================================================
   db.js — MySQL connection pool and transactions (SDD 6.1)
   ===================================================================== */
"use strict";
const mysql = require("mysql2/promise");
const { ENV } = require("./config");

const pool = mysql.createPool(Object.assign({}, ENV.db, {
  connectionLimit: 10,
  timezone: "Z",                 // every DATETIME is stored and read as UTC
  charset: "utf8mb4",            // Arabic text and emoji
  supportBigNumbers: true
}));

/**
 * Run fn(tx) inside one transaction. If anything fails, nothing is saved.
 * tx.conn         — the connection to use for every query
 * tx.afterCommit  — functions to run once the data is saved (e.g. emails)
 * tx.silent       — true while loading the sample data: no emails
 */
async function withTx(fn, opts) {
  const conn = await pool.getConnection();
  const tx = { conn, afterCommit: [], silent: !!(opts && opts.silent) };
  try {
    await conn.beginTransaction();
    const out = await fn(tx);
    await conn.commit();
    tx.afterCommit.forEach(f => { Promise.resolve().then(f).catch(e => console.error("[after commit]", e.message)); });
    return out;
  } catch (e) {
    try { await conn.rollback(); } catch (ignore) { /* connection lost */ }
    throw e;
  } finally {
    conn.release();
  }
}

/** Short helper: rows of a SELECT. */
async function q(c, sql, params) { const [rows] = await c.query(sql, params); return rows; }
async function one(c, sql, params) { return (await q(c, sql, params))[0] || null; }

module.exports = { pool, withTx, q, one };
