/* =====================================================================
   routes.js — the REST endpoints from SDD 7.2 (plus the additions).
   They are the same paths, inputs and outputs as the browser demo
   (js/mock-server.js → handle()), so js/api.js works with both.
   ===================================================================== */
"use strict";
const express = require("express");
const multer = require("multer");
const { SYS } = require("./config");
const { pool, withTx, q, one } = require("./db");
const { HttpError } = require("./errors");
const Authentication = require("./modules/authentication");
const AccessControl = require("./modules/accessControl");
const TechnicianAssignment = require("./modules/technicianAssignment");
const StatusTracking = require("./modules/statusTracking");
const RequestManagement = require("./modules/requestManagement");
const Replacement = require("./modules/replacement");
const Reviews = require("./modules/reviews");
const Cancellation = require("./modules/cancellation");
const Dashboard = require("./modules/dashboard");
const { publicUser, categoryView, requestViews, requestView } = require("./modules/views");
const { iso } = require("./errors");

const router = express.Router();

// Photos are kept in memory until they pass the checks, then written to disk.
// The limit is one byte over 5 MB, so a photo of exactly 5 MB is still allowed (NFR-05).
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: SYS.photo.maxBytes + 1, files: 1, fields: 20 } });

/** Wrap an async handler so errors go to the error handler. */
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const id = (req) => Number(req.params.id);

/** Every request: read the token (if any) and load the user. */
router.use((req, res, next) => {
  const m = /^Bearer (.+)$/.exec(req.get("Authorization") || "");
  Authentication.userFromToken(m && m[1]).then(u => { req.user = u; next(); }, next);
});
const need = (...roles) => (req, res, next) => {
  try { roles.length ? AccessControl.requireRole(req.user, roles) : AccessControl.requireUser(req.user); next(); }
  catch (e) { next(e); }
};

/* ---- Authentication ---- */
router.post("/login", h(async (req, res) => {
  res.json(await Authentication.login(req.body && req.body.username, req.body && req.body.password));
}));
router.post("/demo/reset", (req, res, next) => next(new HttpError(403, "Resetting the demo data only works in the browser demo. On the real server, run “npm run setup” instead.")));

router.get("/me", need(), h(async (req, res) => res.json(await publicUser(pool, req.user))));
router.get("/categories", need(), h(async (req, res) => {
  res.json((await q(pool, "SELECT * FROM categories WHERE is_active = 1 ORDER BY category_id")).map(categoryView));
}));

/* ---- Requests ---- */
router.get("/requests", need(), h(async (req, res) => {
  const s = AccessControl.scopeSql(req.user);
  const rows = await q(pool, `SELECT r.* FROM maintenance_requests r WHERE ${s.sql} ORDER BY r.submitted_at DESC`, s.params);
  res.json(await requestViews(pool, rows, false));
}));

router.post("/requests", need("Tenant"), upload.single("photo"), h(async (req, res) => {
  res.status(201).json(await RequestManagement.create(req.user, req.body || {}, req.file || null));
}));

router.get("/requests/:id(\\d+)", need(), h(async (req, res) => {
  const r = await one(pool, "SELECT * FROM maintenance_requests WHERE request_id = ?", [id(req)]);
  if (!r) throw new HttpError(404, "Request not found.");
  if (!AccessControl.canSeeRequest(req.user, r)) throw new HttpError(403, "Access denied. You can only open your own requests.");
  const view = await requestView(pool, r, true);
  if (req.user.role === "Property Manager") view.eligibleTechnicians = await eligible(r.category_id);
  res.json(view);
}));

async function eligible(categoryId) {
  const list = await TechnicianAssignment.eligibleForManager(pool, categoryId);
  const cats = new Map((await q(pool, "SELECT category_id, category_name FROM categories")).map(c => [c.category_id, c.category_name]));
  const ratings = await q(pool, "SELECT technician_id AS id, COUNT(*) AS n, AVG(rating) AS avg FROM reviews GROUP BY technician_id");
  return list.sort((a, b) => a.user_id - b.user_id).map(t => {
    const rt = ratings.find(x => x.id === t.user_id);
    return { id: t.user_id, fullName: t.full_name, active: Number(t.active), categoryName: cats.get(t.category_id) || "",
      rating: { count: rt ? Number(rt.n) : 0, average: rt ? Number(rt.avg) : null } };
  });
}

router.patch("/requests/:id(\\d+)/status", need("Technician"), h(async (req, res) => {
  res.json(await withTx(tx => StatusTracking.apply(tx, id(req), req.body.status, req.user.user_id, req.body.outcome)));
}));
router.patch("/requests/:id(\\d+)/replacement", need("Technician"), h(async (req, res) => {
  res.json(await withTx(tx => Replacement.report(tx, id(req), req.user.user_id, req.body.item, req.body.note)));
}));
router.patch("/requests/:id(\\d+)/cancel", need("Tenant"), h(async (req, res) => {
  res.json(await withTx(tx => Cancellation.cancel(tx, req.user, id(req), req.body.reason, req.body.note)));
}));
router.post("/requests/:id(\\d+)/review", need("Tenant"), h(async (req, res) => {
  res.status(201).json(await withTx(tx => Reviews.create(tx, req.user, id(req), req.body.rating, req.body.comment)));
}));
router.get("/reviews", need(), h(async (req, res) => res.json(await Reviews.list(pool, req.user))));

/* ---- Property Manager ---- */
router.patch("/requests/:id(\\d+)/assignment", need("Property Manager"), h(async (req, res) => {
  const requestId = id(req), techId = Number(req.body.technicianId);
  await withTx(async (tx) => {
    const r = await one(tx.conn, "SELECT * FROM maintenance_requests WHERE request_id = ? FOR UPDATE", [requestId]);
    if (!r) throw new HttpError(404, "Request not found.");
    if (SYS.closedStatuses.includes(r.status)) throw new HttpError(400, "This request is already closed, so it cannot be reassigned.");
    const ok = (await TechnicianAssignment.eligibleForManager(tx.conn, r.category_id)).some(t => t.user_id === techId);
    if (!ok) throw new HttpError(400, "Please choose a Technician who handles this type of repair.");
    if (r.assigned_technician_id === techId) throw new HttpError(400, "This Technician is already assigned to the request.");
    await TechnicianAssignment.assign(tx, requestId, techId, req.user.user_id);
  });
  const r = await one(pool, "SELECT * FROM maintenance_requests WHERE request_id = ?", [requestId]);
  res.json(await requestView(pool, r, true));
}));
router.get("/dashboard", need("Property Manager"), h(async (req, res) => res.json(await Dashboard.summary(pool))));
router.get("/technicians", need("Property Manager"), h(async (req, res) => res.json(await Dashboard.technicians(pool))));

/* ---- Notifications ---- */
router.get("/notifications", need(), h(async (req, res) => {
  const rows = await q(pool, "SELECT * FROM notification_log WHERE recipient_user_id = ? ORDER BY created_at DESC, notification_id DESC LIMIT 200", [req.user.user_id]);
  res.json(rows.map(n => ({
    id: n.notification_id, requestId: n.request_id, recipientUserId: n.recipient_user_id, eventType: n.event_type,
    title: n.title, message: n.message, channel: "email", deliveryStatus: n.delivery_status, attemptCount: n.attempt_count,
    createdAt: iso(n.created_at), read: !!n.is_read, email: req.user.email
  })));
}));
router.post("/notifications/read-all", need(), h(async (req, res) => {
  await q(pool, "UPDATE notification_log SET is_read = 1 WHERE recipient_user_id = ?", [req.user.user_id]);
  res.json({ ok: true });
}));
router.patch("/notifications/:id(\\d+)/read", need(), h(async (req, res) => {
  await q(pool, "UPDATE notification_log SET is_read = 1 WHERE notification_id = ? AND recipient_user_id = ?", [id(req), req.user.user_id]);
  res.json({ ok: true });
}));

router.use((req, res, next) => next(new HttpError(404, "Not found.")));

module.exports = router;
