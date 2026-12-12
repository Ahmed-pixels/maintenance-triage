/* Replacement module (addition) — the Technician reports that an item cannot be
   repaired. The status stays In Progress; the request is flagged until Resolved. */
"use strict";
const { q, one } = require("../db");
const { HttpError } = require("../errors");
const Clock = require("../clock");
const StatusTracking = require("./statusTracking");
const Notification = require("./notification");

async function report(tx, requestId, techId, item, note) {
  const req = await one(tx.conn, "SELECT * FROM maintenance_requests WHERE request_id = ? FOR UPDATE", [requestId]);
  if (!req) throw new HttpError(404, "Request not found.");
  if (req.assigned_technician_id !== techId) throw new HttpError(403, "Access denied. Only the assigned Technician can report this.");
  if (req.status !== "In Progress") throw new HttpError(400, "Please press “Start work” first. A replacement can be reported while the job is In Progress.");
  const it = String(item || "").trim(), nt = String(note || "").trim();
  const msg = "Please write what needs to be replaced, for example “Kitchen tap”.";
  if (it.length < 2) throw new HttpError(400, msg, { fields: { item: msg } });
  if (it.length > 120 || nt.length > 500) throw new HttpError(400, "Please make the text shorter.");
  const now = Clock.now();
  await q(tx.conn, `UPDATE maintenance_requests SET replacement_item = ?, replacement_note = ?, replacement_reported_at = ?,
      replacement_reported_by = ?, updated_at = ? WHERE request_id = ?`, [it, nt, now, techId, now, requestId]);
  await StatusTracking.record(tx, requestId, req.status, req.status, techId, { kind: "replacement", item: it, note: nt });
  await Notification.send(tx, "replacement", requestId, { item: it });
  return { requestId, replacement: { item: it, note: nt, reportedAt: now.toISOString(), reportedById: techId } };
}
module.exports = { report };
