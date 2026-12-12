/* =====================================================================
   Notification module (FR-09, SDD 5.1)
   1. Inside the same transaction as the change, one notification_log row is
      written per person (status 'Pending'). The app shows these in-app.
   2. After the change is saved, an email is sent with Nodemailer (SMTP).
      A failed email is tried again up to 3 more times (4 attempts in all,
      waiting 2 s, 4 s, 8 s). Failure never undoes the request change.
   3. If no SMTP server is set in .env, nothing is sent: the row is marked
      'Logged' and the email is printed in the server console instead.
   The English texts are the same as in the browser demo (js/mock-server.js).
   ===================================================================== */
"use strict";
const nodemailer = require("nodemailer");
const { SYS, ENV } = require("../config");
const { pool, q, one } = require("../db");
const Clock = require("../clock");

const transporter = ENV.smtp.host ? nodemailer.createTransport({
  host: ENV.smtp.host, port: ENV.smtp.port, secure: ENV.smtp.port === 465,
  auth: ENV.smtp.user ? { user: ENV.smtp.user, pass: ENV.smtp.pass } : undefined
}) : null;

const short = (t) => (t.length > 60 ? t.slice(0, 57).trim() + "…" : t);

/** Build the messages for one event and save them (inside the transaction). */
async function send(tx, event, requestId, ctx) {
  const c = tx.conn;
  const req = await one(c, `SELECT r.*, c.category_name, t.full_name AS tenant_name, t.unit AS tenant_unit,
      tech.full_name AS tech_name
    FROM maintenance_requests r
    JOIN categories c ON c.category_id = r.category_id
    JOIN users t ON t.user_id = r.tenant_id
    LEFT JOIN users tech ON tech.user_id = r.assigned_technician_id
    WHERE r.request_id = ?`, [requestId]);
  const cat = req.category_name, ref = "#" + req.request_id;
  const techId = req.assigned_technician_id, tech = req.tech_name;
  const place = (req.tenant_unit ? req.tenant_unit + ", " : "") + req.location;
  const out = [];
  const push = (userId, eventType, title, message) => out.push({ userId, eventType, title, message });

  if (event === "assigned") {
    push(req.tenant_id, "assignment", "A technician has been chosen",
      `${tech} (${cat}) will look after your request ${ref}: “${short(req.description)}”.`);
    push(techId, "assignment", "New job assigned to you",
      `Request ${ref} — ${cat} at ${place}. Priority: ${req.priority_level}.`);
  } else if (event === "reassigned") {
    push(req.tenant_id, "assignment", "Your technician has changed", `${tech} will now look after your request ${ref}.`);
    push(techId, "assignment", "New job assigned to you", `Request ${ref} — ${cat} at ${place}. Priority: ${req.priority_level}.`);
    if (ctx.previousTechId) push(ctx.previousTechId, "assignment", "A job was moved to another technician",
      `Request ${ref} has been given to ${tech}. You no longer need to work on it.`);
  } else if (event === "status") {
    const tenantText = {
      "In Progress": ["Work has started", `${tech} has started working on your request ${ref}.`],
      "Resolved": ["Your problem has been fixed", `${tech} has marked your request ${ref} as Resolved (${req.outcome === "Replaced" ? "the item was replaced with a new one" : "repaired"}). Please tell us how it went.`]
    }[req.status];
    push(req.tenant_id, "status_change", tenantText[0], tenantText[1]);
    push(techId, "status_change", `Status saved: ${req.status}`, `You changed request ${ref} from ${ctx.oldStatus} to ${req.status}.`);
  } else if (event === "replacement") {
    push(req.tenant_id, "replacement", "Something needs to be replaced",
      `${tech} found that the ${ctx.item.toLowerCase()} cannot be repaired and must be replaced. Your request ${ref} stays In Progress until this is done.`);
    push(techId, "replacement", "Replacement report saved",
      `You reported that the ${ctx.item.toLowerCase()} for request ${ref} needs to be replaced. The tenant and the property manager can see it.`);
  } else if (event === "cancelled") {
    push(req.tenant_id, "cancelled", "Your request was cancelled",
      `You cancelled request ${ref}. Reason: ${req.cancel_reason.toLowerCase()}. You can send a new request at any time.`);
    if (techId) push(techId, "cancelled", "A job was cancelled",
      `The tenant cancelled request ${ref} (${cat} at ${place}). You do not need to visit. Reason: ${req.cancel_reason.toLowerCase()}.`);
  } else if (event === "review") {
    push(techId, "review", "You received a review",
      `${req.tenant_name.split(" ")[0]} gave you ${ctx.rating} out of 5 stars for request ${ref}.`);
  }

  const ids = [];
  for (const n of out) {
    const [res] = await c.query(`INSERT INTO notification_log
        (request_id, recipient_user_id, event_type, delivery_status, attempt_count, created_at, title, message)
        VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
      [req.request_id, n.userId, n.eventType, tx.silent ? "Logged" : "Pending", Clock.now(), n.title, n.message]);
    ids.push(res.insertId);
  }
  if (!tx.silent && ids.length) tx.afterCommit.push(() => deliver(ids));
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));

/** Send the emails for saved notification rows (runs after the transaction). */
async function deliver(ids) {
  for (const id of ids) {
    const n = await one(pool, `SELECT n.*, u.email, u.full_name FROM notification_log n
      JOIN users u ON u.user_id = n.recipient_user_id WHERE n.notification_id = ?`, [id]);
    if (!n) continue;
    if (!transporter) {
      console.log(`[email not configured] To: ${n.email} | ${n.title} | ${n.message}`);
      await q(pool, "UPDATE notification_log SET delivery_status = 'Logged' WHERE notification_id = ?", [id]);
      continue;
    }
    let attempt = 0, sent = false;
    while (!sent && attempt < SYS.notification.maxAttempts) {
      attempt += 1;
      try {
        await transporter.sendMail({
          from: ENV.smtp.from, to: `"${n.full_name}" <${n.email}>`,
          subject: `${n.title} (request #${n.request_id})`,
          text: `Hello ${n.full_name},\n\n${n.message}\n\nYou can see all details after logging in.\n\nMaintenance team`
        });
        sent = true;
      } catch (e) {
        console.error(`[email] attempt ${attempt} for notification ${id} failed: ${e.message}`);
        if (attempt < SYS.notification.maxAttempts) await wait(2000 * 2 ** (attempt - 1));
      }
    }
    await q(pool, "UPDATE notification_log SET delivery_status = ?, attempt_count = ? WHERE notification_id = ?",
      [sent ? "Sent" : "Failed", attempt, id]);
  }
}

module.exports = { send, deliver };
