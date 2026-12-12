/* =====================================================================
   Technician Assignment module (FR-06, FR-11, SDD 5.5)
   Rule: a Technician whose category matches; fewest active requests
   (Assigned + In Progress); if equal, the one assigned least recently.
   The request update and the assignments row are written in ONE transaction.
   ===================================================================== */
"use strict";
const { SYS } = require("../config");
const { q, one } = require("../db");
const Clock = require("../clock");
const StatusTracking = require("./statusTracking");
const Notification = require("./notification");

/** Workload numbers for every active Technician (optionally only one category). */
async function workload(c, categoryId) {
  const where = categoryId ? "AND p.category_id = ?" : "";
  return q(c, `
    SELECT u.user_id, u.full_name, p.category_id,
      (SELECT COUNT(*) FROM maintenance_requests r
        WHERE r.assigned_technician_id = u.user_id AND r.status IN (?)) AS active,
      (SELECT MAX(a.assigned_at) FROM assignments a WHERE a.technician_id = u.user_id) AS last_at
    FROM technician_profiles p JOIN users u ON u.user_id = p.technician_id
    WHERE u.is_active = 1 ${where}
    ORDER BY active ASC, last_at ASC, u.user_id ASC`,   // NULL (never assigned) sorts first in MySQL
    categoryId ? [SYS.assignmentRule.activeStatuses, categoryId] : [SYS.assignmentRule.activeStatuses]);
}

/** The Technician to assign automatically, or null ("Other", or no match). */
async function chooseTechnician(tx, categoryId) {
  const cat = await one(tx.conn, "SELECT manager_assigns FROM categories WHERE category_id = ?", [categoryId]);
  if (!cat || cat.manager_assigns) return null;
  // Lock this category's Technicians so two requests at the same moment cannot both pick the same "least busy" person.
  await q(tx.conn, "SELECT technician_id FROM technician_profiles WHERE category_id = ? FOR UPDATE", [categoryId]);
  const list = await workload(tx.conn, categoryId);
  return list.length ? list[0].user_id : null;
}

/** Technicians a Property Manager may choose: matching ones, or for "Other" any active Technician. */
async function eligibleForManager(c, categoryId) {
  const cat = await one(c, "SELECT manager_assigns FROM categories WHERE category_id = ?", [categoryId]);
  return workload(c, cat && cat.manager_assigns ? null : categoryId);
}

/** Record an assignment or reassignment. byUserId = null when automatic. */
async function assign(tx, requestId, techId, byUserId) {
  const c = tx.conn, now = Clock.now();
  const req = await one(c, "SELECT * FROM maintenance_requests WHERE request_id = ? FOR UPDATE", [requestId]);
  const previousTechId = req.assigned_technician_id;
  await q(c, "UPDATE assignments SET ended_at = ? WHERE request_id = ? AND ended_at IS NULL", [now, requestId]);
  await q(c, "INSERT INTO assignments (request_id, technician_id, assigned_by_user_id, assigned_at) VALUES (?, ?, ?, ?)",
    [requestId, techId, byUserId, now]);

  if (req.status === "Submitted") {
    await q(c, "UPDATE maintenance_requests SET assigned_technician_id = ?, status = 'Assigned', updated_at = ? WHERE request_id = ?", [techId, now, requestId]);
    await StatusTracking.record(tx, requestId, "Submitted", "Assigned", byUserId, { toTechId: techId });
    await Notification.send(tx, "assigned", requestId, {});
  } else {
    await q(c, "UPDATE maintenance_requests SET assigned_technician_id = ?, updated_at = ? WHERE request_id = ?", [techId, now, requestId]);
    await StatusTracking.record(tx, requestId, req.status, req.status, byUserId, { kind: "reassigned", fromTechId: previousTechId, toTechId: techId });
    await Notification.send(tx, "reassigned", requestId, { previousTechId });
  }
}

module.exports = { workload, chooseTechnician, eligibleForManager, assign };
