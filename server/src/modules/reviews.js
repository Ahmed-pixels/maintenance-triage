/* Reviews module (addition) — a Tenant rates the Technician 1–5 stars once a
   request is Resolved. One review per request (UNIQUE key in MySQL as well). */
"use strict";
const { SYS } = require("../config");
const { q, one } = require("../db");
const { HttpError } = require("../errors");
const Clock = require("../clock");
const Notification = require("./notification");
const { lookups, reviewView } = require("./views");

async function create(tx, user, requestId, rating, comment) {
  const req = await one(tx.conn, "SELECT * FROM maintenance_requests WHERE request_id = ? FOR UPDATE", [requestId]);
  if (!req) throw new HttpError(404, "Request not found.");
  if (req.tenant_id !== user.user_id) throw new HttpError(403, "Access denied. You can only review your own requests.");
  if (req.status !== "Resolved") throw new HttpError(400, "You can leave a review when the request is Resolved.");
  if (await one(tx.conn, "SELECT review_id FROM reviews WHERE request_id = ?", [requestId])) throw new HttpError(409, "You have already reviewed this request. Thank you!");
  const n = Number(rating);
  const msg = "Please choose from 1 to 5 stars.";
  if (!Number.isInteger(n) || n < SYS.review.min || n > SYS.review.max) throw new HttpError(400, msg, { fields: { rating: msg } });
  const c = String(comment || "").trim();
  if (c.length > SYS.review.commentMax) throw new HttpError(400, `Please shorten your comment to ${SYS.review.commentMax} letters or fewer.`);
  const [res] = await tx.conn.query("INSERT INTO reviews (request_id, tenant_id, technician_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [requestId, user.user_id, req.assigned_technician_id, n, c || null, Clock.now()]);
  await Notification.send(tx, "review", requestId, { rating: n });
  const row = await one(tx.conn, "SELECT * FROM reviews WHERE review_id = ?", [res.insertId]);
  const L = await lookups(tx.conn);
  return reviewView(row, L, L.cats.get(req.category_id).category_name);
}

/** GET /api/reviews — Technicians see their own, Tenants theirs, Managers all. */
async function list(c, user) {
  const where = user.role === "Property Manager" ? "1 = 1" : user.role === "Technician" ? "v.technician_id = ?" : "v.tenant_id = ?";
  const rows = await q(c, `SELECT v.*, r.category_id FROM reviews v JOIN maintenance_requests r ON r.request_id = v.request_id
    WHERE ${where} ORDER BY v.created_at DESC`, [user.user_id]);
  const L = await lookups(c);
  return rows.map(r => reviewView(r, L, L.cats.get(r.category_id).category_name));
}
module.exports = { create, list };
