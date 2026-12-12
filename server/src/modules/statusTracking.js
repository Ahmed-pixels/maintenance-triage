/* =====================================================================
   Status Tracking module (FR-07, NFR-16)
   Only the assigned Technician may move a request forward, and only in the
   order Assigned → In Progress → Resolved. Every change is kept in status_history.
   ===================================================================== */
"use strict";
const { SYS } = require("../config");
const { q, one } = require("../db");
const { HttpError } = require("../errors");
const Clock = require("../clock");

/** Write one status_history row (also used for events that keep the status). */
async function record(tx, requestId, oldStatus, newStatus, byUserId, extra) {
  const x = extra || {};
  await q(tx.conn, `INSERT INTO status_history
      (request_id, old_status, new_status, changed_by_user_id, changed_at,
       event_kind, from_technician_id, to_technician_id, detail_item, detail_note, outcome, reason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [requestId, oldStatus, newStatus, byUserId || null, Clock.now(),
     x.kind || "status", x.fromTechId || null, x.toTechId || null, x.item || null,
     x.note === undefined ? null : x.note, x.outcome || null, x.reason || null]);
}

const isAllowed = (from, to) => (SYS.allowedTransitions[from] || []).includes(to);

async function apply(tx, requestId, newStatus, byUserId, outcome) {
  const Notification = require("./notification");
  const req = await one(tx.conn, "SELECT * FROM maintenance_requests WHERE request_id = ? FOR UPDATE", [requestId]);
  if (!req) throw new HttpError(404, "Request not found.");
  if (req.assigned_technician_id !== byUserId) throw new HttpError(403, "Access denied. Only the assigned Technician can change this status.");
  if (!isAllowed(req.status, newStatus) || newStatus === "Assigned") {
    throw new HttpError(400, `The status cannot change from "${req.status}" to "${newStatus}". The order is Assigned → In Progress → Resolved.`);
  }
  let finalOutcome = null;
  if (newStatus === "Resolved") {
    finalOutcome = outcome || (req.replacement_item ? "Replaced" : "Repaired");
    if (!SYS.outcomes.includes(finalOutcome)) throw new HttpError(400, "Please choose whether the item was repaired or replaced.");
  }
  await q(tx.conn, "UPDATE maintenance_requests SET status = ?, outcome = COALESCE(?, outcome), updated_at = ? WHERE request_id = ?",
    [newStatus, finalOutcome, Clock.now(), requestId]);
  await record(tx, requestId, req.status, newStatus, byUserId, finalOutcome ? { outcome: finalOutcome } : null);
  await Notification.send(tx, "status", requestId, { oldStatus: req.status });
  return { requestId, status: newStatus };
}

module.exports = { record, isAllowed, apply };
