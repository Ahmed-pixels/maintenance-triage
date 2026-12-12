/* Access Control module (FR-02, FR-12, NFR-08) — checked on the server for every request. */
"use strict";
const { HttpError } = require("../errors");

function requireUser(user) {
  if (!user) throw new HttpError(401, "Your session has ended. Please log in again.");
}
function requireRole(user, roles) {
  requireUser(user);
  if (!roles.includes(user.role)) throw new HttpError(403, "Access denied. Your account cannot open this page.");
}
/** Tenants see their own requests, Technicians their assigned ones, Managers all. */
function canSeeRequest(user, r) {
  if (user.role === "Property Manager") return true;
  if (user.role === "Tenant") return r.tenant_id === user.user_id;
  if (user.role === "Technician") return r.assigned_technician_id === user.user_id;
  return false;
}
/** SQL WHERE part that applies the same rule to a list. */
function scopeSql(user) {
  if (user.role === "Property Manager") return { sql: "1 = 1", params: [] };
  if (user.role === "Tenant") return { sql: "r.tenant_id = ?", params: [user.user_id] };
  return { sql: "r.assigned_technician_id = ?", params: [user.user_id] };
}
module.exports = { requireUser, requireRole, canSeeRequest, scopeSql };
