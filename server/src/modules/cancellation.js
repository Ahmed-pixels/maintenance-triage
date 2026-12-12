/* Cancellation module (addition) — the Tenant cancels a request that is still
   Submitted or Assigned. The current assignment ends, so it no longer counts
   in the Technician's workload. */
"use strict";
const { SYS } = require("../config");
const { q, one } = require("../db");
const { HttpError } = require("../errors");
const Clock = require("../clock");
const StatusTracking = require("./statusTracking");
const Notification = require("./notification");

async function cancel(tx, user, requestId, reason, note) {
  const req = await one(tx.conn, "SELECT * FROM maintenance_requests WHERE request_id = ? FOR UPDATE", [requestId]);
  if (!req) throw new HttpError(404, "Request not found.");
  if (req.tenant_id !== user.user_id) throw new HttpError(403, "Access denied. You can only cancel your own requests.");
  if (!SYS.cancellableStatuses.includes(req.status)) {
    throw new HttpError(400, req.status === "In Progress"
      ? "Work has already started, so this request cannot be cancelled here. Please call the property office."
      : "This request is already closed.");
  }
  const msg = "Please choose why you are cancelling.";
  if (!SYS.cancelReasons.includes(reason)) throw new HttpError(400, msg, { fields: { reason: msg } });
  const nt = String(note || "").trim();
  if (nt.length > 300) throw new HttpError(400, "Please make the note shorter (300 letters or fewer).");
  const now = Clock.now();
  await q(tx.conn, "UPDATE assignments SET ended_at = ? WHERE request_id = ? AND ended_at IS NULL", [now, requestId]);
  await q(tx.conn, "UPDATE maintenance_requests SET status = 'Cancelled', cancel_reason = ?, cancel_note = ?, updated_at = ? WHERE request_id = ?",
    [reason, nt || null, now, requestId]);
  await StatusTracking.record(tx, requestId, req.status, "Cancelled", user.user_id, { kind: "cancelled", reason, note: nt });
  await Notification.send(tx, "cancelled", requestId, {});
  return { requestId, status: "Cancelled" };
}
module.exports = { cancel };
