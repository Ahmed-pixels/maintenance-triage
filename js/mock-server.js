/* =====================================================================
   mock-server.js — SIMULATED back end (runs inside the browser)
   ---------------------------------------------------------------------
   This file stands in for the Node.js REST API + MySQL database described
   in the SDD so the prototype can be demonstrated without a server.
     • Data is stored in localStorage (this browser only).
     • Emails are NOT sent; each one is recorded in a simulated
       notification_log and shown inside the app.
   It is split into the same modules as the SDD (section 5.1) so the logic
   can be moved to the real back end with minimal change:
     Database · Authentication · AccessControl · PriorityScoring ·
     TechnicianAssignment · StatusTracking · Notification ·
     RequestManagement · Replacement · Reviews · Cancellation · Dashboard · Router
   (Replacement, Reviews, Cancellation and access preferences are
   additions beyond the current SRS.)
   ===================================================================== */

window.MockServer = (function () {
  "use strict";

  const CFG = window.APP_CONFIG;
  const SYS = window.SYSTEM_CONFIG;

  /* Clock — can be moved back in time while replaying the sample data. */
  const Clock = { offset: null, now() { return this.offset !== null ? this.offset : Date.now(); } };
  const iso = (ms) => new Date(ms).toISOString();

  /* Error helper that maps to HTTP status codes in SDD 7.4 */
  function httpError(status, message, extra) {
    return Object.assign({ status, error: { message } }, extra || {});
  }

  /* ------------------------------------------------------------------
     Database module — load/save the whole data set in localStorage.
     ------------------------------------------------------------------ */
  const Database = {
    data: null,

    /** Load data from localStorage, or create it from the seed. */
    load() {
      if (this.data) return this.data;
      try {
        const raw = localStorage.getItem(CFG.STORAGE_KEY);
        if (raw) { this.data = JSON.parse(raw); return this.data; }
      } catch (e) { /* corrupted storage → reseed */ }
      this.seed();
      return this.data;
    },

    /** Persist data. Throws if the browser storage is full. */
    save() { localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(this.data)); },

    /** Next auto-increment id for a table. */
    nextId(table, start) {
      const rows = this.data[table];
      return rows.length ? Math.max(...rows.map(r => r.id)) + 1 : start;
    },

    /** Build a fresh data set by replaying the sample requests through the
        real modules, so history and notifications are always consistent. */
    seed() {
      const S = window.MOCK_SEED;
      this.data = {
        users: JSON.parse(JSON.stringify(S.users)),
        categories: S.categories.map(c => Object.assign({ isActive: true }, c)),
        technicianProfiles: S.technicianProfiles.slice(),
        requests: [], assignments: [], statusHistory: [], notifications: [], reviews: []
      };
      const HOUR = 3600e3, MIN = 60e3, now = Date.now();

      // Build a list of timed events, then replay them in time order.
      const events = [];
      S.requests.forEach(r => {
        const t0 = now - r.ago * HOUR;
        events.push({ t: t0, type: "create", r });
        if (r.tech) events.push({ t: t0 + r.assignAfter * MIN, type: "assign", r });
        if (r.startAfter) events.push({ t: t0 + r.startAfter * HOUR, type: "start", r });
        if (r.replace) events.push({ t: t0 + r.replace.after * HOUR, type: "replace", r });
        if (r.resolveAfter) events.push({ t: t0 + r.resolveAfter * HOUR, type: "resolve", r });
        if (r.review) events.push({ t: t0 + (r.resolveAfter + r.review.after) * HOUR, type: "review", r });
        if (r.cancel) events.push({ t: t0 + r.cancel.after * HOUR, type: "cancel", r });
      });
      events.sort((a, b) => a.t - b.t);

      events.forEach(ev => {
        Clock.offset = ev.t;
        const r = ev.r;
        if (ev.type === "create") {
          this.data.requests.push({
            id: r.id, tenantId: r.tenant, categoryId: r.cat, description: r.desc, location: r.loc,
            urgency: r.urgency, safetyRisk: r.safety,
            priorityLevel: PriorityScoring.calculate(r.urgency, r.safety),
            status: "Submitted", assignedTechnicianId: null, replacement: null, outcome: null,
            accessTime: (r.access && r.access.time) || "Any time", entryPermission: !!(r.access && r.access.enter),
            accessNote: (r.access && r.access.note) || "", cancelReason: null, cancelNote: null,
            photo: r.photo ? S.photos[r.photo] : null, photoName: r.photo ? "photo.jpg" : null,
            submittedAt: iso(ev.t), updatedAt: iso(ev.t)
          });
          StatusTracking.record(r.id, null, "Submitted", r.tenant);
        } else if (ev.type === "assign") {
          TechnicianAssignment.assign(r.id, r.tech, r.byManager ? 301 : null);
        } else if (ev.type === "start") {
          StatusTracking.apply(r.id, "In Progress", r.tech);
        } else if (ev.type === "replace") {
          Replacement.report(r.id, r.tech, r.replace.item, r.replace.note);
        } else if (ev.type === "resolve") {
          StatusTracking.apply(r.id, "Resolved", r.tech, r.outcome || "Repaired");
        } else if (ev.type === "review") {
          Reviews.create(findUser(r.tenant), r.id, r.review.rating, r.review.comment);
        } else if (ev.type === "cancel") {
          Cancellation.cancel(findUser(r.tenant), r.id, r.cancel.reason, r.cancel.note);
        }
      });
      Clock.offset = null;

      // Older notifications are marked as read; the last 30 hours stay "new".
      this.data.notifications.forEach(n => { n.read = (now - Date.parse(n.createdAt)) > 30 * HOUR; });
      this.save();
    },

    /** Remove all demo data and start again from the seed. */
    reset() { localStorage.removeItem(CFG.STORAGE_KEY); this.data = null; this.seed(); }
  };

  const db = () => Database.load();
  const findUser = (id) => db().users.find(u => u.id === id);
  const findCategory = (id) => db().categories.find(c => c.id === id);
  const findRequest = (id) => db().requests.find(r => r.id === id);

  /* ------------------------------------------------------------------
     Authentication module (FR-01) — login, lock after 5 failed tries.
     ------------------------------------------------------------------ */
  const Authentication = {
    /** Check username/password; returns a session or an error. */
    login(username, password) {
      const name = String(username || "").trim().toLowerCase();
      const user = db().users.find(u => u.username.toLowerCase() === name);
      const generic = "The username or password is not correct. Please check them and try again.";
      if (!user || !user.isActive) return httpError(401, generic);

      const nowMs = Clock.now();
      if (user.lockedUntil && Date.parse(user.lockedUntil) > nowMs) {
        const mins = Math.ceil((Date.parse(user.lockedUntil) - nowMs) / 60e3);
        return httpError(423, `This account is locked for your safety after too many wrong tries. Please try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
      }
      if (user.password !== password) {     // real server: bcrypt.compare()
        user.failedLoginCount += 1;
        const left = SYS.login.maxFailedAttempts - user.failedLoginCount;
        if (left <= 0) {
          user.lockedUntil = iso(nowMs + SYS.login.lockMinutes * 60e3);
          user.failedLoginCount = 0;
          Database.save();
          return httpError(423, `Too many wrong tries. For your safety this account is locked for ${SYS.login.lockMinutes} minutes.`);
        }
        Database.save();
        return httpError(401, generic, { attemptsLeft: left });
      }
      user.failedLoginCount = 0; user.lockedUntil = null; Database.save();
      // Real server: a signed token with an expiry time (SDD 6.2).
      const token = "demo." + btoa(JSON.stringify({ uid: user.id, exp: nowMs + 8 * 3600e3 }));
      return { status: 200, data: { token, role: user.role, user: publicUser(user) } };
    },

    /** Read the user from a token; null if missing/expired. */
    userFromToken(token) {
      if (!token || !token.startsWith("demo.")) return null;
      try {
        const p = JSON.parse(atob(token.slice(5)));
        if (p.exp < Date.now()) return null;
        const user = findUser(p.uid);
        return user && user.isActive ? user : null;
      } catch (e) { return null; }
    }
  };

  /** Fields that are safe to send to the browser (never the password). */
  function publicUser(u) {
    if (!u) return null;
    const out = { id: u.id, username: u.username, fullName: u.fullName, role: u.role, email: u.email };
    if (u.unit) out.unit = u.unit;
    if (u.role === "Technician") {
      const prof = db().technicianProfiles.find(p => p.technicianId === u.id);
      const cat = prof && findCategory(prof.categoryId);
      out.categoryId = prof ? prof.categoryId : null;
      out.categoryName = cat ? cat.name : null;
    }
    return out;
  }

  /* ------------------------------------------------------------------
     Access Control module (FR-02, FR-12, NFR-08)
     ------------------------------------------------------------------ */
  const AccessControl = {
    /** Allow only the listed roles. */
    requireRole(user, roles) {
      if (!user) return httpError(401, "Please log in to continue.");
      if (!roles.includes(user.role)) return httpError(403, "Access denied. Your account cannot open this page.");
      return null;
    },
    /** Tenants see their own requests, Technicians their assigned ones, Managers all. */
    canSeeRequest(user, req) {
      if (user.role === "Property Manager") return true;
      if (user.role === "Tenant") return req.tenantId === user.id;
      if (user.role === "Technician") return req.assignedTechnicianId === user.id;
      return false;
    }
  };

  /* ------------------------------------------------------------------
     Priority Scoring module (FR-05) — rule read from SYSTEM_CONFIG.
     ------------------------------------------------------------------ */
  const PriorityScoring = {
    /** Emergency if safety risk, otherwise the urgency selected. */
    calculate(urgency, safetyRisk) {
      const rule = SYS.priorityRule;
      if (safetyRisk === true) return rule.safetyRiskPriority;
      return rule.urgencyToPriority[urgency];
    }
  };

  /* ------------------------------------------------------------------
     Technician Assignment module (FR-06, FR-11)
     ------------------------------------------------------------------ */
  const TechnicianAssignment = {
    /** Number of Assigned + In Progress requests for a Technician. */
    activeCount(techId) {
      return db().requests.filter(r => r.assignedTechnicianId === techId &&
        SYS.assignmentRule.activeStatuses.includes(r.status)).length;
    },

    /** Time this Technician was last given a request (0 if never). */
    lastAssignedAt(techId) {
      const times = db().assignments.filter(a => a.technicianId === techId).map(a => Date.parse(a.assignedAt));
      return times.length ? Math.max(...times) : 0;
    },

    /** Technicians whose repair category equals the category (active accounts only).
        A category marked managerAssigns ("Other") has no automatic match. */
    candidates(categoryId) {
      const cat = findCategory(categoryId);
      if (cat && cat.managerAssigns) return [];
      return db().technicianProfiles
        .filter(p => p.categoryId === categoryId)
        .map(p => findUser(p.technicianId))
        .filter(u => u && u.isActive);
    },

    /** Technicians a Property Manager may pick: the matching ones, or for
        "Other" any active Technician (the manager decides who fits best). */
    eligibleForManager(categoryId) {
      const cat = findCategory(categoryId);
      if (!cat || !cat.managerAssigns) return this.candidates(categoryId);
      return db().technicianProfiles.map(p => findUser(p.technicianId)).filter(u => u && u.isActive);
    },

    /** Pick: fewest active requests; tie → assigned least recently. */
    chooseTechnician(categoryId) {
      const list = this.candidates(categoryId).map(t => ({
        tech: t, active: this.activeCount(t.id), last: this.lastAssignedAt(t.id)
      }));
      if (!list.length) return null;
      list.sort((a, b) => a.active - b.active || a.last - b.last || a.tech.id - b.tech.id);
      return list[0].tech;
    },

    /** Record an assignment (or reassignment) and notify the people involved.
        byUserId = null when the system assigned it automatically. */
    assign(requestId, techId, byUserId) {
      const req = findRequest(requestId);
      const nowIso = iso(Clock.now());
      const previousTechId = req.assignedTechnicianId;
      // close the current assignment record (if any)
      db().assignments.filter(a => a.requestId === requestId && !a.endedAt).forEach(a => { a.endedAt = nowIso; });
      db().assignments.push({
        id: Database.nextId("assignments", 1), requestId, technicianId: techId,
        assignedByUserId: byUserId, assignedAt: nowIso, endedAt: null
      });
      req.assignedTechnicianId = techId;
      req.updatedAt = nowIso;

      if (req.status === "Submitted") {
        StatusTracking.record(requestId, "Submitted", "Assigned", byUserId);
        req.status = "Assigned";
        Notification.send("assigned", req, { techId });
      } else {
        // Reassignment keeps the status; it is written to the history as an event.
        StatusTracking.record(requestId, req.status, req.status, byUserId, {
          kind: "reassigned", fromTechId: previousTechId, toTechId: techId
        });
        Notification.send("reassigned", req, { techId, previousTechId });
      }
    }
  };

  /* ------------------------------------------------------------------
     Status Tracking module (FR-07, NFR-16)
     ------------------------------------------------------------------ */
  const StatusTracking = {
    /** Write one status_history row. */
    record(requestId, oldStatus, newStatus, byUserId, extra) {
      db().statusHistory.push(Object.assign({
        id: Database.nextId("statusHistory", 1), requestId, oldStatus, newStatus,
        changedByUserId: byUserId || null, changedAt: iso(Clock.now())
      }, extra || {}));
    },

    /** Is this change allowed by the workflow? */
    isAllowed(from, to) { return (SYS.allowedTransitions[from] || []).includes(to); },

    /** Apply a Technician's status change after checking the rules.
        outcome ("Repaired" | "Replaced") is recorded when it becomes Resolved. */
    apply(requestId, newStatus, byUserId, outcome) {
      const req = findRequest(requestId);
      if (!req) return httpError(404, "Request not found.");
      if (req.assignedTechnicianId !== byUserId) return httpError(403, "Access denied. Only the assigned Technician can change this status.");
      if (!this.isAllowed(req.status, newStatus) || newStatus === "Assigned") {
        return httpError(400, `The status cannot change from "${req.status}" to "${newStatus}". The order is Assigned → In Progress → Resolved.`);
      }
      if (newStatus === "Resolved") {
        const o = outcome || (req.replacement ? "Replaced" : "Repaired");
        if (!SYS.outcomes.includes(o)) return httpError(400, "Please choose whether the item was repaired or replaced.");
        req.outcome = o;
      }
      const old = req.status;
      req.status = newStatus;
      req.updatedAt = iso(Clock.now());
      this.record(requestId, old, newStatus, byUserId, newStatus === "Resolved" ? { outcome: req.outcome } : null);
      Notification.send("status", req, { oldStatus: old });
      return { status: 200, data: { requestId, status: newStatus } };
    }
  };

  /* ------------------------------------------------------------------
     Notification module (FR-09) — SIMULATED email.
     A real server would call Nodemailer/SMTP here and retry up to 3 times.
     ------------------------------------------------------------------ */
  const Notification = {
    /** Create notification_log rows for the Tenant and Technician(s). */
    send(event, req, ctx) {
      const cat = findCategory(req.categoryId).name;
      const ref = "#" + req.id;
      const tech = req.assignedTechnicianId ? findUser(req.assignedTechnicianId) : null;
      const out = [];
      const push = (userId, eventType, title, message) => out.push({ userId, eventType, title, message });

      if (event === "assigned") {
        push(req.tenantId, "assignment", "A technician has been chosen",
          `${tech.fullName} (${cat}) will look after your request ${ref}: “${short(req.description)}”.`);
        push(tech.id, "assignment", "New job assigned to you",
          `Request ${ref} — ${cat} at ${tenantPlace(req)}. Priority: ${req.priorityLevel}.`);
      } else if (event === "reassigned") {
        const prev = ctx.previousTechId ? findUser(ctx.previousTechId) : null;
        push(req.tenantId, "assignment", "Your technician has changed",
          `${tech.fullName} will now look after your request ${ref}.`);
        push(tech.id, "assignment", "New job assigned to you",
          `Request ${ref} — ${cat} at ${tenantPlace(req)}. Priority: ${req.priorityLevel}.`);
        if (prev) push(prev.id, "assignment", "A job was moved to another technician",
          `Request ${ref} has been given to ${tech.fullName}. You no longer need to work on it.`);
      } else if (event === "status") {
        const tenantText = {
          "In Progress": ["Work has started", `${tech.fullName} has started working on your request ${ref}.`],
          "Resolved": ["Your problem has been fixed", `${tech.fullName} has marked your request ${ref} as Resolved (${req.outcome === "Replaced" ? "the item was replaced with a new one" : "repaired"}). Please tell us how it went.`]
        }[req.status];
        push(req.tenantId, "status_change", tenantText[0], tenantText[1]);
        push(tech.id, "status_change", `Status saved: ${req.status}`,
          `You changed request ${ref} from ${ctx.oldStatus} to ${req.status}.`);
      }

      if (event === "replacement") {
        push(req.tenantId, "replacement", "Something needs to be replaced",
          `${tech.fullName} found that the ${ctx.item.toLowerCase()} cannot be repaired and must be replaced. Your request ${ref} stays In Progress until this is done.`);
        push(tech.id, "replacement", "Replacement report saved",
          `You reported that the ${ctx.item.toLowerCase()} for request ${ref} needs to be replaced. The tenant and the property manager can see it.`);
      } else if (event === "cancelled") {
        push(req.tenantId, "cancelled", "Your request was cancelled",
          `You cancelled request ${ref}. Reason: ${req.cancelReason.toLowerCase()}. You can send a new request at any time.`);
        if (tech) push(tech.id, "cancelled", "A job was cancelled",
          `The tenant cancelled request ${ref} (${cat} at ${tenantPlace(req)}). You do not need to visit. Reason: ${req.cancelReason.toLowerCase()}.`);
      } else if (event === "review") {
        push(tech.id, "review", "You received a review",
          `${findUser(req.tenantId).fullName.split(" ")[0]} gave you ${ctx.rating} out of 5 stars for request ${ref}.`);
      }

      out.forEach(n => {
        db().notifications.push({
          id: Database.nextId("notifications", 1), requestId: req.id, recipientUserId: n.userId,
          eventType: n.eventType, title: n.title, message: n.message,
          channel: "email", deliveryStatus: "Sent (simulated)", attemptCount: 1,
          createdAt: iso(Clock.now()), read: false
        });
      });
    }
  };
  const short = (t) => (t.length > 60 ? t.slice(0, 57).trim() + "…" : t);
  const tenantPlace = (req) => { const t = findUser(req.tenantId); return (t && t.unit ? t.unit + ", " : "") + req.location; };

  /* ------------------------------------------------------------------
     Request Management module (FR-03, FR-04, FR-08, FR-13)
     ------------------------------------------------------------------ */
  const RequestManagement = {
    /** Validate fields and photo; returns { field: message } (empty if valid). */
    validate(b) {
      const e = {};
      const cat = findCategory(Number(b.categoryId));
      if (!cat || !cat.isActive) e.categoryId = "Please choose what kind of problem it is.";
      const loc = String(b.location || "").trim();
      if (loc.length < SYS.location.min) e.location = "Please tell us where the problem is — for example “Kitchen”.";
      else if (loc.length > SYS.location.max) e.location = "Please use a shorter description of the place (255 letters or fewer).";
      const desc = String(b.description || "").trim();
      if (desc.length < SYS.description.min) e.description = `Please describe the problem in a few words (at least ${SYS.description.min} letters).`;
      else if (desc.length > SYS.description.max) e.description = `Please shorten the description to ${SYS.description.max} letters or fewer.`;
      if (!["High", "Medium", "Low"].includes(b.urgency)) e.urgency = "Please choose how urgent the problem is.";
      if (typeof b.safetyRisk !== "boolean") e.safetyRisk = "Please answer Yes or No: is anyone at risk of harm?";
      if (b.accessTime !== undefined && !SYS.accessTimes.includes(b.accessTime)) e.access = "Please choose when the technician can visit.";
      if (String(b.accessNote || "").length > SYS.accessNoteMax) e.access = `Please shorten the note for the technician to ${SYS.accessNoteMax} letters or fewer.`;
      if (b.photo) {
        if (!SYS.photo.allowedTypes.includes(b.photo.type)) e.photo = "This file cannot be used. Please choose a photo in JPEG or PNG format.";
        else if (b.photo.size > SYS.photo.maxBytes) e.photo = "This photo is too large. Photos must be 5 MB or smaller.";
      }
      return e;
    },

    /** An open request from the same Tenant, same category and same place. */
    findDuplicate(tenantId, categoryId, location) {
      const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();   // works for Arabic too
      const loc = norm(location);
      if (!loc) return null;
      // Same place = every word of the shorter description appears as a whole word in the
      // longer one: "Kitchen" matches "Kitchen sink", but "Room 1" does not match "Room 10".
      const words = (t) => t.split(" ");
      const within = (a, b) => { const w = new Set(words(b)); return words(a).every(x => w.has(x)); };
      return db().requests.find(r => { const o = norm(r.location);
        return r.tenantId === tenantId && r.categoryId === categoryId && !SYS.closedStatuses.includes(r.status) &&
          o && (within(o, loc) || within(loc, o)); });
    },

    /** Validate, check duplicates, set priority, save, then assign. */
    create(user, b) {
      const errors = this.validate(b);
      if (Object.keys(errors).length) {
        if (errors.photo && /too large/.test(errors.photo)) return httpError(413, errors.photo, { fields: errors });
        return httpError(400, "Some answers need to be corrected.", { fields: errors });
      }
      const categoryId = Number(b.categoryId);
      if (!b.confirmDuplicate) {
        const dup = this.findDuplicate(user.id, categoryId, b.location);
        if (dup) return httpError(409, "You already have an open request that looks the same.", { existing: requestView(dup, user) });
      }
      const nowIso = iso(Clock.now());
      const req = {
        id: Database.nextId("requests", 1001), tenantId: user.id, categoryId,
        description: String(b.description).trim(), location: String(b.location).trim(),
        urgency: b.urgency, safetyRisk: b.safetyRisk,
        priorityLevel: PriorityScoring.calculate(b.urgency, b.safetyRisk),
        status: "Submitted", assignedTechnicianId: null, replacement: null, outcome: null,
        accessTime: b.accessTime || "Any time", entryPermission: b.entryPermission === true,
        accessNote: String(b.accessNote || "").trim(), cancelReason: null, cancelNote: null,
        photo: b.photo ? b.photo.dataUrl : null, photoName: b.photo ? b.photo.name : null,
        submittedAt: nowIso, updatedAt: nowIso
      };
      db().requests.push(req);
      StatusTracking.record(req.id, null, "Submitted", user.id);

      const tech = TechnicianAssignment.chooseTechnician(categoryId);
      if (tech) TechnicianAssignment.assign(req.id, tech.id, null);

      try { Database.save(); }
      catch (e) {
        // Storage full (e.g. very large photo) → roll back, keep the form data on screen.
        Database.data = null; Database.load();
        return httpError(500, "Something went wrong while saving. Please try again — your answers are still here. (Demo storage may be full: try a smaller photo or reset the demo data.)");
      }
      return { status: 201, data: { requestId: req.id, status: req.status, priority: req.priorityLevel, request: requestView(req, user) } };
    }
  };

  /** Shape a request for the browser, including names and history. */
  function requestView(r, viewer, withHistory) {
    const cat = findCategory(r.categoryId);
    const tenant = findUser(r.tenantId);
    const tech = r.assignedTechnicianId ? findUser(r.assignedTechnicianId) : null;
    const firstAssign = db().assignments.filter(a => a.requestId === r.id)
      .sort((a, b) => Date.parse(a.assignedAt) - Date.parse(b.assignedAt))[0];
    const v = {
      id: r.id, categoryId: r.categoryId, categoryName: cat.name, categoryIcon: cat.icon,
      description: r.description, location: r.location, urgency: r.urgency, safetyRisk: r.safetyRisk,
      priorityLevel: r.priorityLevel, status: r.status, photo: r.photo, photoName: r.photoName,
      submittedAt: r.submittedAt, updatedAt: r.updatedAt,
      firstAssignedAt: firstAssign ? firstAssign.assignedAt : null,
      tenant: tenant ? { id: tenant.id, fullName: tenant.fullName, unit: tenant.unit } : null,
      technician: tech ? { id: tech.id, fullName: tech.fullName } : null,
      managerAssigns: !!cat.managerAssigns,
      accessTime: r.accessTime || "Any time", entryPermission: !!r.entryPermission, accessNote: r.accessNote || "",
      cancelReason: r.cancelReason || null, cancelNote: r.cancelNote || null,
      canCancel: SYS.cancellableStatuses.includes(r.status),
      outcome: r.outcome || null,
      replacement: r.replacement ? Object.assign({}, r.replacement, {
        reportedBy: (findUser(r.replacement.reportedById) || {}).fullName || "—" }) : null,
      review: reviewView(db().reviews.find(x => x.requestId === r.id))
    };
    if (withHistory) {
      v.history = db().statusHistory.filter(h => h.requestId === r.id)
        .sort((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt) || a.id - b.id)
        .map(h => {
          const by = h.changedByUserId ? findUser(h.changedByUserId) : null;
          const out = { oldStatus: h.oldStatus, newStatus: h.newStatus, changedAt: h.changedAt, kind: h.kind || "status",
            item: h.item, note: h.note, outcome: h.outcome, reason: h.reason,
            changedBy: by ? { fullName: by.fullName, role: by.role } : { fullName: "The system", role: "System" } };
          if (h.newStatus === "Assigned" && h.oldStatus === "Submitted") {
            const a = db().assignments.filter(x => x.requestId === r.id && x.assignedAt <= h.changedAt).slice(-1)[0];
            const t = a && findUser(a.technicianId); out.technicianName = t ? t.fullName : null;
          }
          if (h.kind === "reassigned") {
            const f = findUser(h.fromTechId), t = findUser(h.toTechId);
            out.fromName = f ? f.fullName : "—"; out.technicianName = t ? t.fullName : "—";
          }
          return out;
        });
    }
    return v;
  }

  /* ------------------------------------------------------------------
     Replacement module (addition) — the Technician reports that an item
     cannot be repaired. The status stays In Progress (the documented
     Assigned → In Progress → Resolved flow is unchanged) and the request
     is flagged until it is Resolved with the outcome "Replaced".
     ------------------------------------------------------------------ */
  const Replacement = {
    report(requestId, techId, item, note) {
      const req = findRequest(requestId);
      if (!req) return httpError(404, "Request not found.");
      if (req.assignedTechnicianId !== techId) return httpError(403, "Access denied. Only the assigned Technician can report this.");
      if (req.status !== "In Progress") return httpError(400, "Please press “Start work” first. A replacement can be reported while the job is In Progress.");
      const it = String(item || "").trim(), nt = String(note || "").trim();
      if (it.length < 2) return httpError(400, "Please write what needs to be replaced, for example “Kitchen tap”.", { fields: { item: "Please write what needs to be replaced, for example “Kitchen tap”." } });
      if (it.length > 120 || nt.length > 500) return httpError(400, "Please make the text shorter.");
      req.replacement = { item: it, note: nt, reportedAt: iso(Clock.now()), reportedById: techId };
      req.updatedAt = iso(Clock.now());
      StatusTracking.record(requestId, req.status, req.status, techId, { kind: "replacement", item: it, note: nt });
      Notification.send("replacement", req, { item: it });
      return { status: 200, data: { requestId, replacement: req.replacement } };
    }
  };

  /* ------------------------------------------------------------------
     Reviews module (addition) — a Tenant rates the Technician 1–5 stars
     once a request is Resolved. One review per request.
     ------------------------------------------------------------------ */
  const Reviews = {
    create(user, requestId, rating, comment) {
      const req = findRequest(requestId);
      if (!req) return httpError(404, "Request not found.");
      if (req.tenantId !== user.id) return httpError(403, "Access denied. You can only review your own requests.");
      if (req.status !== "Resolved") return httpError(400, "You can leave a review when the request is Resolved.");
      if (db().reviews.some(r => r.requestId === requestId)) return httpError(409, "You have already reviewed this request. Thank you!");
      const n = Number(rating);
      if (!Number.isInteger(n) || n < SYS.review.min || n > SYS.review.max) return httpError(400, "Please choose from 1 to 5 stars.", { fields: { rating: "Please choose from 1 to 5 stars." } });
      const c = String(comment || "").trim();
      if (c.length > SYS.review.commentMax) return httpError(400, `Please shorten your comment to ${SYS.review.commentMax} letters or fewer.`);
      const row = { id: Database.nextId("reviews", 1), requestId, tenantId: user.id, technicianId: req.assignedTechnicianId,
        rating: n, comment: c, createdAt: iso(Clock.now()) };
      db().reviews.push(row);
      Notification.send("review", req, { rating: n });
      return { status: 201, data: reviewView(row) };
    },
    /** Average rating for one Technician. */
    stats(techId) {
      const rows = db().reviews.filter(r => r.technicianId === techId);
      return { count: rows.length, average: rows.length ? rows.reduce((a, b) => a + b.rating, 0) / rows.length : null };
    }
  };

  /** Shape a review for the browser. */
  function reviewView(r) {
    if (!r) return null;
    const t = findUser(r.tenantId), tech = findUser(r.technicianId), req = findRequest(r.requestId);
    return { id: r.id, requestId: r.requestId, rating: r.rating, comment: r.comment, createdAt: r.createdAt,
      tenantName: t ? t.fullName : "—", technicianId: r.technicianId, technicianName: tech ? tech.fullName : "—",
      categoryName: req ? findCategory(req.categoryId).name : "" };
  }

  /* ------------------------------------------------------------------
     Cancellation module (addition) — the Tenant cancels a request that
     is still Submitted or Assigned (work has not started). The current
     assignment ends, so it no longer counts in the Technician's workload.
     ------------------------------------------------------------------ */
  const Cancellation = {
    cancel(user, requestId, reason, note) {
      const req = findRequest(requestId);
      if (!req) return httpError(404, "Request not found.");
      if (req.tenantId !== user.id) return httpError(403, "Access denied. You can only cancel your own requests.");
      if (!SYS.cancellableStatuses.includes(req.status)) {
        return httpError(400, req.status === "In Progress"
          ? "Work has already started, so this request cannot be cancelled here. Please call the property office."
          : "This request is already closed.");
      }
      if (!SYS.cancelReasons.includes(reason)) return httpError(400, "Please choose why you are cancelling.", { fields: { reason: "Please choose why you are cancelling." } });
      const nt = String(note || "").trim();
      if (nt.length > 300) return httpError(400, "Please make the note shorter (300 letters or fewer).");
      const nowIso = iso(Clock.now());
      db().assignments.filter(a => a.requestId === requestId && !a.endedAt).forEach(a => { a.endedAt = nowIso; });
      const old = req.status;
      req.status = "Cancelled"; req.cancelReason = reason; req.cancelNote = nt; req.updatedAt = nowIso;
      StatusTracking.record(requestId, old, "Cancelled", user.id, { kind: "cancelled", reason, note: nt });
      Notification.send("cancelled", req, {});
      return { status: 200, data: { requestId, status: "Cancelled" } };
    }
  };

  /* ------------------------------------------------------------------
     Dashboard module (FR-10, FR-11)
     ------------------------------------------------------------------ */
  const Dashboard = {
    /** Counts by status, workload per Technician, average response time. */
    summary() {
      const reqs = db().requests;
      const byStatus = { "Submitted": 0, "Assigned": 0, "In Progress": 0, "Resolved": 0, "Cancelled": 0 };
      const open = (r) => !SYS.closedStatuses.includes(r.status);
      reqs.forEach(r => { byStatus[r.status] += 1; });
      // Response time = submission → first assignment (SDD 6.4, glossary)
      const times = reqs.map(r => {
        const first = db().assignments.filter(a => a.requestId === r.id).map(a => Date.parse(a.assignedAt)).sort((a, b) => a - b)[0];
        return first ? first - Date.parse(r.submittedAt) : null;
      }).filter(x => x !== null);
      const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
      return {
        total: reqs.length, byStatus,
        averageResponseMs: avg, responseSampleSize: times.length,
        unassigned: reqs.filter(r => r.status === "Submitted").length,
        openEmergencies: reqs.filter(r => r.priorityLevel === "Emergency" && open(r)).length,
        awaitingReplacement: reqs.filter(r => r.replacement && open(r)).length,
        averageRating: db().reviews.length ? db().reviews.reduce((a, b) => a + b.rating, 0) / db().reviews.length : null,
        reviewCount: db().reviews.length,
        technicians: this.technicians()
      };
    },

    /** Every Technician with workload numbers. */
    technicians() {
      return db().technicianProfiles.map(p => {
        const u = findUser(p.technicianId);
        const mine = db().requests.filter(r => r.assignedTechnicianId === u.id);
        const last = TechnicianAssignment.lastAssignedAt(u.id);
        return {
          id: u.id, fullName: u.fullName, categoryId: p.categoryId, categoryName: findCategory(p.categoryId).name,
          active: TechnicianAssignment.activeCount(u.id),
          assigned: mine.filter(r => r.status === "Assigned").length,
          inProgress: mine.filter(r => r.status === "In Progress").length,
          resolved: mine.filter(r => r.status === "Resolved").length,
          replaced: mine.filter(r => r.outcome === "Replaced").length,
          rating: Reviews.stats(u.id),
          latestReview: reviewView(db().reviews.filter(x => x.technicianId === u.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]),
          lastAssignedAt: last ? iso(last) : null
        };
      });
    }
  };

  /* ------------------------------------------------------------------
     Router — the REST endpoints from SDD 7.2 (plus a few helpers).
     ------------------------------------------------------------------ */
  function handle(method, path, body, token) {
    Database.load();
    const user = Authentication.userFromToken(token);
    const m = (re) => path.match(re);
    let x;

    if (method === "POST" && path === "/api/login") return Authentication.login(body.username, body.password);
    if (method === "POST" && path === "/api/demo/reset") { Database.reset(); return { status: 200, data: { ok: true } }; }

    if (!user) return httpError(401, "Your session has ended. Please log in again.");

    if (method === "GET" && path === "/api/me") return { status: 200, data: publicUser(user) };
    if (method === "GET" && path === "/api/categories") return { status: 200, data: db().categories.filter(c => c.isActive) };

    // List requests — scoped by role (NFR-08)
    if (method === "GET" && path === "/api/requests") {
      const list = db().requests.filter(r => AccessControl.canSeeRequest(user, r)).map(r => requestView(r, user));
      return { status: 200, data: list };
    }
    // Submit a request — Tenant only
    if (method === "POST" && path === "/api/requests") {
      const deny = AccessControl.requireRole(user, ["Tenant"]); if (deny) return deny;
      return RequestManagement.create(user, body);
    }
    // Request details and history
    if (method === "GET" && (x = m(/^\/api\/requests\/(\d+)$/))) {
      const r = findRequest(Number(x[1]));
      if (!r) return httpError(404, "Request not found.");
      if (!AccessControl.canSeeRequest(user, r)) return httpError(403, "Access denied. You can only open your own requests.");
      const view = requestView(r, user, true);
      if (user.role === "Property Manager") {
        view.eligibleTechnicians = TechnicianAssignment.eligibleForManager(r.categoryId).map(t => {
          const p = db().technicianProfiles.find(x => x.technicianId === t.id);
          return { id: t.id, fullName: t.fullName, active: TechnicianAssignment.activeCount(t.id),
            categoryName: p ? findCategory(p.categoryId).name : "", rating: Reviews.stats(t.id) };
        });
      }
      return { status: 200, data: view };
    }
    // Update status — assigned Technician only (FR-07)
    if (method === "PATCH" && (x = m(/^\/api\/requests\/(\d+)\/status$/))) {
      const deny = AccessControl.requireRole(user, ["Technician"]); if (deny) return deny;
      const res = StatusTracking.apply(Number(x[1]), body.status, user.id, body.outcome);
      if (res.status === 200) Database.save();
      return res;
    }
    // Report that an item cannot be repaired — assigned Technician (addition)
    if (method === "PATCH" && (x = m(/^\/api\/requests\/(\d+)\/replacement$/))) {
      const deny = AccessControl.requireRole(user, ["Technician"]); if (deny) return deny;
      const res = Replacement.report(Number(x[1]), user.id, body.item, body.note);
      if (res.status === 200) Database.save();
      return res;
    }
    // Tenant cancels a request before work starts (addition)
    if (method === "PATCH" && (x = m(/^\/api\/requests\/(\d+)\/cancel$/))) {
      const deny = AccessControl.requireRole(user, ["Tenant"]); if (deny) return deny;
      const res = Cancellation.cancel(user, Number(x[1]), body.reason, body.note);
      if (res.status === 200) Database.save();
      return res;
    }
    // Tenant review of the Technician (addition)
    if (method === "POST" && (x = m(/^\/api\/requests\/(\d+)\/review$/))) {
      const deny = AccessControl.requireRole(user, ["Tenant"]); if (deny) return deny;
      const res = Reviews.create(user, Number(x[1]), body.rating, body.comment);
      if (res.status === 201) Database.save();
      return res;
    }
    // Reviews — Technicians see their own, Tenants theirs, Managers all
    if (method === "GET" && path === "/api/reviews") {
      const rows = db().reviews.filter(r => user.role === "Property Manager" ||
        (user.role === "Technician" && r.technicianId === user.id) || (user.role === "Tenant" && r.tenantId === user.id))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(reviewView);
      return { status: 200, data: rows };
    }
    // Manage assignment — Property Manager only (FR-11)
    if (method === "PATCH" && (x = m(/^\/api\/requests\/(\d+)\/assignment$/))) {
      const deny = AccessControl.requireRole(user, ["Property Manager"]); if (deny) return deny;
      const r = findRequest(Number(x[1]));
      if (!r) return httpError(404, "Request not found.");
      if (SYS.closedStatuses.includes(r.status)) return httpError(400, "This request is already closed, so it cannot be reassigned.");
      const techId = Number(body.technicianId);
      const ok = TechnicianAssignment.eligibleForManager(r.categoryId).some(t => t.id === techId);
      if (!ok) return httpError(400, "Please choose a Technician who handles this type of repair.");
      if (r.assignedTechnicianId === techId) return httpError(400, "This Technician is already assigned to the request.");
      TechnicianAssignment.assign(r.id, techId, user.id);
      Database.save();
      return { status: 200, data: requestView(r, user, true) };
    }
    // Dashboard — Property Manager only (FR-10)
    if (method === "GET" && path === "/api/dashboard") {
      const deny = AccessControl.requireRole(user, ["Property Manager"]); if (deny) return deny;
      return { status: 200, data: Dashboard.summary() };
    }
    if (method === "GET" && path === "/api/technicians") {
      const deny = AccessControl.requireRole(user, ["Property Manager"]); if (deny) return deny;
      return { status: 200, data: Dashboard.technicians() };
    }
    // Notifications for the logged-in user
    if (method === "GET" && path === "/api/notifications") {
      const list = db().notifications.filter(n => n.recipientUserId === user.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id)
        .map(n => Object.assign({}, n, { email: user.email }));
      return { status: 200, data: list };
    }
    if (method === "POST" && path === "/api/notifications/read-all") {
      db().notifications.forEach(n => { if (n.recipientUserId === user.id) n.read = true; });
      Database.save(); return { status: 200, data: { ok: true } };
    }
    if (method === "PATCH" && (x = m(/^\/api\/notifications\/(\d+)\/read$/))) {
      const n = db().notifications.find(k => k.id === Number(x[1]) && k.recipientUserId === user.id);
      if (n) { n.read = true; Database.save(); }
      return { status: 200, data: { ok: true } };
    }
    return httpError(404, "Not found.");
  }

  return { handle, _modules: { Database, PriorityScoring, TechnicianAssignment, StatusTracking } };
})();
