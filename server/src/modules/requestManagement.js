/* =====================================================================
   Request Management module (FR-03, FR-04, FR-08, FR-13)
   Validate → check for a duplicate → set priority → save → assign,
   all in one transaction. The photo is saved as a file with a random name;
   only its path is stored in MySQL (SDD 6.2).
   ===================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { SYS, ENV } = require("../config");
const { withTx, q, one } = require("../db");
const { HttpError } = require("../errors");
const Clock = require("../clock");
const PriorityScoring = require("./priorityScoring");
const TechnicianAssignment = require("./technicianAssignment");
const StatusTracking = require("./statusTracking");
const { requestView } = require("./views");

/** Multipart forms send text, so "true"/"false" become real true/false. */
function bool(v) {
  if (v === true || v === "true") return true;
  if (v === false || v === "false") return false;
  return undefined;
}

/** Check the first bytes, so a renamed file cannot pass as a photo. */
function photoKind(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  return null;
}

async function validate(c, b, file) {
  const e = {};
  const cat = await one(c, "SELECT * FROM categories WHERE category_id = ?", [Number(b.categoryId) || 0]);
  if (!cat || !cat.is_active) e.categoryId = "Please choose what kind of problem it is.";
  const loc = String(b.location || "").trim();
  if (loc.length < SYS.location.min) e.location = "Please tell us where the problem is — for example “Kitchen”.";
  else if (loc.length > SYS.location.max) e.location = "Please use a shorter description of the place (255 letters or fewer).";
  const desc = String(b.description || "").trim();
  if (desc.length < SYS.description.min) e.description = `Please describe the problem in a few words (at least ${SYS.description.min} letters).`;
  else if (desc.length > SYS.description.max) e.description = `Please shorten the description to ${SYS.description.max} letters or fewer.`;
  if (!["High", "Medium", "Low"].includes(b.urgency)) e.urgency = "Please choose how urgent the problem is.";
  if (typeof b.safetyRisk !== "boolean") e.safetyRisk = "Please answer Yes or No: is anyone at risk of harm?";
  if (b.accessTime && !SYS.accessTimes.includes(b.accessTime)) e.access = "Please choose when the technician can visit.";
  if (String(b.accessNote || "").length > SYS.accessNoteMax) e.access = `Please shorten the note for the technician to ${SYS.accessNoteMax} letters or fewer.`;
  if (file) {
    if (!SYS.photo.allowedTypes.includes(file.mimetype) || !photoKind(file.buffer)) e.photo = "This file cannot be used. Please choose a photo in JPEG or PNG format.";
    else if (file.size > SYS.photo.maxBytes) e.photo = "This photo is too large. Photos must be 5 MB or smaller.";
  }
  return e;
}

/** An open request from the same Tenant, same category and same place (works for Arabic too). */
async function findDuplicate(c, tenantId, categoryId, location) {
  const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const loc = norm(location);
  if (!loc) return null;
  const rows = await q(c, "SELECT * FROM maintenance_requests WHERE tenant_id = ? AND category_id = ? AND status NOT IN (?)",
    [tenantId, categoryId, SYS.closedStatuses]);
  // Same place = every word of the shorter description appears as a whole word in the
  // longer one: "Kitchen" matches "Kitchen sink", but "Room 1" does not match "Room 10".
  const words = (t) => t.split(" ");
  const within = (a, b) => { const w = new Set(words(b)); return words(a).every(x => w.has(x)); };
  return rows.find(r => { const o = norm(r.location); return o && (within(o, loc) || within(loc, o)); }) || null;
}

/** Insert the request row + first history row (also used by the seed script with a fixed id). */
async function insert(tx, f) {
  const now = Clock.now();
  const [res] = await tx.conn.query(`INSERT INTO maintenance_requests
      (request_id, tenant_id, category_id, description, location, urgency, safety_risk, priority_level, status,
       photo_path, photo_name, access_time, entry_permission, access_note, submitted_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?, ?)`,
    [f.id || null, f.tenantId, f.categoryId, f.description, f.location, f.urgency, f.safetyRisk,
     PriorityScoring.calculate(f.urgency, f.safetyRisk), f.photoPath || null, f.photoName || null,
     f.accessTime || "Any time", !!f.entryPermission, f.accessNote || null, now, now]);
  const id = res.insertId;
  await StatusTracking.record(tx, id, null, "Submitted", f.tenantId);
  return id;
}

/** POST /api/requests — Tenant submits a request. */
async function create(user, body, file) {
  const b = Object.assign({}, body, {
    safetyRisk: bool(body.safetyRisk), entryPermission: bool(body.entryPermission) === true,
    confirmDuplicate: bool(body.confirmDuplicate) === true
  });
  let savedFile = null;
  try {
    return await withTx(async (tx) => {
      // Lock this Tenant's row FIRST, before any other read in the transaction:
      // two identical requests sent at the same moment (a double click) then run
      // one after the other, and the second one sees the first (FR-13, AF-08).
      await q(tx.conn, "SELECT user_id FROM users WHERE user_id = ? FOR UPDATE", [user.user_id]);
      const errors = await validate(tx.conn, b, file);
      if (Object.keys(errors).length) {
        if (errors.photo && /too large/.test(errors.photo)) throw new HttpError(413, errors.photo, { fields: errors });
        throw new HttpError(400, "Some answers need to be corrected.", { fields: errors });
      }
      const categoryId = Number(b.categoryId);
      if (!b.confirmDuplicate) {
        const dup = await findDuplicate(tx.conn, user.user_id, categoryId, b.location);
        if (dup) throw new HttpError(409, "You already have an open request that looks the same.", { existing: await requestView(tx.conn, dup) });
      }
      let photoPath = null;
      if (file) {
        const dir = path.join(ENV.uploads, "requests");
        fs.mkdirSync(dir, { recursive: true });
        photoPath = "requests/" + crypto.randomBytes(16).toString("hex") + "." + photoKind(file.buffer);
        fs.writeFileSync(path.join(ENV.uploads, photoPath), file.buffer);
        savedFile = path.join(ENV.uploads, photoPath);
      }
      const id = await insert(tx, {
        tenantId: user.user_id, categoryId, description: String(b.description).trim(), location: String(b.location).trim(),
        urgency: b.urgency, safetyRisk: b.safetyRisk, photoPath,
        photoName: file ? String(file.originalname || "photo").slice(0, 255) : null,
        accessTime: b.accessTime || "Any time", entryPermission: b.entryPermission, accessNote: String(b.accessNote || "").trim()
      });
      const techId = await TechnicianAssignment.chooseTechnician(tx, categoryId);
      if (techId) await TechnicianAssignment.assign(tx, id, techId, null);
      const row = await one(tx.conn, "SELECT * FROM maintenance_requests WHERE request_id = ?", [id]);
      return { requestId: id, status: row.status, priority: row.priority_level, request: await requestView(tx.conn, row) };
    });
  } catch (e) {
    if (savedFile) fs.rm(savedFile, { force: true }, () => {});   // nothing saved → remove the photo too
    throw e;
  }
}

module.exports = { create, insert, findDuplicate, validate, bool };
