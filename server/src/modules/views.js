/* =====================================================================
   views.js — turns database rows into the JSON the screens expect.
   The shapes are the same as the browser demo (js/mock-server.js), so the
   front end works unchanged with either back end.
   ===================================================================== */
"use strict";
const { SYS } = require("../config");
const { q, one } = require("../db");
const { iso } = require("../errors");

/** Fields that are safe to send to the browser (never the password hash). */
async function publicUser(c, u) {
  if (!u) return null;
  const out = { id: u.user_id, username: u.username, fullName: u.full_name, role: u.role, email: u.email };
  if (u.unit) out.unit = u.unit;
  if (u.role === "Technician") {
    const p = await one(c, `SELECT p.category_id, c.category_name FROM technician_profiles p
      JOIN categories c ON c.category_id = p.category_id WHERE p.technician_id = ?`, [u.user_id]);
    out.categoryId = p ? p.category_id : null;
    out.categoryName = p ? p.category_name : null;
  }
  return out;
}

function categoryView(c) {
  const v = { id: c.category_id, name: c.category_name, icon: c.icon, hint: c.hint, isActive: !!c.is_active };
  if (c.manager_assigns) v.managerAssigns = true;
  return v;
}

/** Names of all users and categories (a building has few, so one query each). */
async function lookups(c) {
  const users = new Map((await q(c, "SELECT user_id, full_name, role, unit FROM users")).map(u => [u.user_id, u]));
  const cats = new Map((await q(c, "SELECT * FROM categories")).map(x => [x.category_id, x]));
  return { users, cats };
}

function reviewView(r, L, categoryName) {
  if (!r) return null;
  const t = L.users.get(r.tenant_id), tech = L.users.get(r.technician_id);
  return { id: r.review_id, requestId: r.request_id, rating: r.rating, comment: r.comment || "", createdAt: iso(r.created_at),
    tenantName: t ? t.full_name : "—", technicianId: r.technician_id, technicianName: tech ? tech.full_name : "—",
    categoryName: categoryName || "" };
}

/** Shape many requests at once (3 extra queries in total, not per request). */
async function requestViews(c, rows, withHistory) {
  if (!rows.length) return [];
  const L = await lookups(c);
  const ids = rows.map(r => r.request_id);
  const firsts = new Map((await q(c, "SELECT request_id, MIN(assigned_at) AS first_at FROM assignments WHERE request_id IN (?) GROUP BY request_id", [ids]))
    .map(x => [x.request_id, x.first_at]));
  const reviews = new Map((await q(c, "SELECT * FROM reviews WHERE request_id IN (?)", [ids])).map(x => [x.request_id, x]));
  const history = withHistory
    ? await q(c, "SELECT * FROM status_history WHERE request_id IN (?) ORDER BY changed_at ASC, history_id ASC", [ids]) : [];

  return rows.map(r => {
    const cat = L.cats.get(r.category_id);
    const tenant = L.users.get(r.tenant_id);
    const tech = r.assigned_technician_id ? L.users.get(r.assigned_technician_id) : null;
    const v = {
      id: r.request_id, categoryId: r.category_id, categoryName: cat.category_name, categoryIcon: cat.icon,
      description: r.description, location: r.location, urgency: r.urgency, safetyRisk: !!r.safety_risk,
      priorityLevel: r.priority_level, status: r.status,
      photo: r.photo_path ? "/uploads/" + r.photo_path : null, photoName: r.photo_name,
      submittedAt: iso(r.submitted_at), updatedAt: iso(r.updated_at),
      firstAssignedAt: iso(firsts.get(r.request_id)),
      tenant: tenant ? { id: r.tenant_id, fullName: tenant.full_name, unit: tenant.unit } : null,
      technician: tech ? { id: r.assigned_technician_id, fullName: tech.full_name } : null,
      managerAssigns: !!cat.manager_assigns,
      accessTime: r.access_time, entryPermission: !!r.entry_permission, accessNote: r.access_note || "",
      cancelReason: r.cancel_reason || null, cancelNote: r.cancel_note || null,
      canCancel: SYS.cancellableStatuses.includes(r.status),
      outcome: r.outcome || null,
      replacement: r.replacement_item ? {
        item: r.replacement_item, note: r.replacement_note || "", reportedAt: iso(r.replacement_reported_at),
        reportedById: r.replacement_reported_by,
        reportedBy: (L.users.get(r.replacement_reported_by) || {}).full_name || "—"
      } : null,
      review: reviewView(reviews.get(r.request_id), L, cat.category_name)
    };
    if (withHistory) {
      v.history = history.filter(h => h.request_id === r.request_id).map(h => {
        const by = h.changed_by_user_id ? L.users.get(h.changed_by_user_id) : null;
        const out = { oldStatus: h.old_status, newStatus: h.new_status, changedAt: iso(h.changed_at), kind: h.event_kind,
          item: h.detail_item || undefined, note: h.detail_note === null ? undefined : h.detail_note,
          outcome: h.outcome || undefined, reason: h.reason || undefined,
          changedBy: by ? { fullName: by.full_name, role: by.role } : { fullName: "The system", role: "System" } };
        const name = (id) => (L.users.get(id) || {}).full_name || "—";
        if (h.old_status === "Submitted" && h.new_status === "Assigned") out.technicianName = h.to_technician_id ? name(h.to_technician_id) : null;
        if (h.event_kind === "reassigned") { out.fromName = name(h.from_technician_id); out.technicianName = name(h.to_technician_id); }
        return out;
      });
    }
    return v;
  });
}

async function requestView(c, row, withHistory) { return (await requestViews(c, [row], withHistory))[0]; }

module.exports = { publicUser, categoryView, lookups, reviewView, requestViews, requestView };
