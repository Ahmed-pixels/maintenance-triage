/* Dashboard module (FR-10, FR-11) — counts are worked out by MySQL (GROUP BY). */
"use strict";
const { SYS } = require("../config");
const { q, one } = require("../db");
const { iso } = require("../errors");
const { lookups, reviewView } = require("./views");

async function technicians(c) {
  const L = await lookups(c);
  const techs = await q(c, `SELECT u.user_id, u.full_name, p.category_id,
      (SELECT MAX(a.assigned_at) FROM assignments a WHERE a.technician_id = u.user_id) AS last_at
    FROM technician_profiles p JOIN users u ON u.user_id = p.technician_id ORDER BY u.user_id`);
  const counts = await q(c, `SELECT assigned_technician_id AS id, status, outcome, COUNT(*) AS n
    FROM maintenance_requests WHERE assigned_technician_id IS NOT NULL GROUP BY assigned_technician_id, status, outcome`);
  const ratings = await q(c, "SELECT technician_id AS id, COUNT(*) AS n, AVG(rating) AS avg FROM reviews GROUP BY technician_id");
  const latest = await q(c, `SELECT v.*, r.category_id FROM reviews v JOIN maintenance_requests r ON r.request_id = v.request_id
    WHERE v.review_id = (SELECT v2.review_id FROM reviews v2 WHERE v2.technician_id = v.technician_id ORDER BY v2.created_at DESC, v2.review_id DESC LIMIT 1)`);

  return techs.map(t => {
    const mine = counts.filter(x => x.id === t.user_id);
    const sum = (f) => mine.filter(f).reduce((a, b) => a + Number(b.n), 0);
    const rt = ratings.find(x => x.id === t.user_id);
    const lr = latest.find(x => x.technician_id === t.user_id);
    return {
      id: t.user_id, fullName: t.full_name, categoryId: t.category_id, categoryName: L.cats.get(t.category_id).category_name,
      active: sum(x => SYS.assignmentRule.activeStatuses.includes(x.status)),
      assigned: sum(x => x.status === "Assigned"),
      inProgress: sum(x => x.status === "In Progress"),
      resolved: sum(x => x.status === "Resolved"),
      replaced: sum(x => x.outcome === "Replaced"),
      rating: { count: rt ? Number(rt.n) : 0, average: rt ? Number(rt.avg) : null },
      latestReview: lr ? reviewView(lr, L, L.cats.get(lr.category_id).category_name) : null,
      lastAssignedAt: iso(t.last_at)
    };
  });
}

async function summary(c) {
  const byStatus = { "Submitted": 0, "Assigned": 0, "In Progress": 0, "Resolved": 0, "Cancelled": 0 };
  (await q(c, "SELECT status, COUNT(*) AS n FROM maintenance_requests GROUP BY status")).forEach(r => { byStatus[r.status] = Number(r.n); });
  // Response time = submission → first assignment (SDD 6.4, glossary)
  const rt = await one(c, `SELECT AVG(TIMESTAMPDIFF(SECOND, r.submitted_at, f.first_at)) AS avg_s, COUNT(*) AS n
    FROM maintenance_requests r JOIN (SELECT request_id, MIN(assigned_at) AS first_at FROM assignments GROUP BY request_id) f
      ON f.request_id = r.request_id`);
  const closed = SYS.closedStatuses;
  const x = await one(c, `SELECT COUNT(*) AS total,
      SUM(status = 'Submitted') AS unassigned,
      SUM(priority_level = 'Emergency' AND status NOT IN (?)) AS emergencies,
      SUM(replacement_item IS NOT NULL AND status NOT IN (?)) AS awaiting
    FROM maintenance_requests`, [closed, closed]);
  const rv = await one(c, "SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews");
  return {
    total: Number(x.total), byStatus,
    averageResponseMs: rt.avg_s === null ? null : Number(rt.avg_s) * 1000, responseSampleSize: Number(rt.n),
    unassigned: Number(x.unassigned || 0), openEmergencies: Number(x.emergencies || 0), awaitingReplacement: Number(x.awaiting || 0),
    averageRating: rv.avg === null ? null : Number(rv.avg), reviewCount: Number(rv.n),
    technicians: await technicians(c)
  };
}

module.exports = { summary, technicians };
