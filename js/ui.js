/* =====================================================================
   ui.js — Shared building blocks for every screen
   (escaping, icons, badges, dates, request cards, stepper, dialogs)
   ===================================================================== */

window.UI = (function () {
  "use strict";

  /** Escape text before putting it into HTML (prevents XSS, NFR-11). */
  function esc(v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /** An SVG icon from the sprite in index.html (decorative → aria-hidden). */
  const FLIP = { "arrow-left": 1, "arrow-right": 1, "chevron-right": 1, "logout": 1 };   // mirrored in Arabic
  function icon(name, cls) {
    return `<svg class="icon ${cls || ""}${FLIP[name] ? " flip" : ""}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
  }

  /* ---- Plain-language meaning of each status and priority ---- */
  const STATUS = {
    "Submitted":   { cls: "status-submitted",  icon: "send",       plain: "We received your request",        tech: "Waiting for a technician",  mgr: "Waiting for a technician" },
    "Assigned":    { cls: "status-assigned",   icon: "user-check", plain: "A technician has been chosen",     tech: "Ready for you to start",    mgr: "Technician chosen, work not started yet" },
    "In Progress": { cls: "status-inprogress", icon: "wrench",     plain: "The technician is working on it",  tech: "You are working on this",   mgr: "Being repaired" },
    "Resolved":    { cls: "status-resolved",   icon: "check-circle", plain: "The problem has been fixed",     tech: "Finished", mgr: "Fixed" },
    "Cancelled":   { cls: "status-cancelled",  icon: "x",          plain: "You cancelled this request",       tech: "Cancelled by the tenant", mgr: "Cancelled by the tenant" }
  };
  /** Open = not Resolved and not Cancelled. */
  const isOpen = (r) => !window.SYSTEM_CONFIG.closedStatuses.includes(r.status);
  const isClosed = (r) => !isOpen(r);

  /* ---- When the technician may visit (addition) ---- */
  const ACCESS = {
    "Any time":  { icon: "clock",    hint: "8 AM – 8 PM" },
    "Morning":   { icon: "sunrise",  hint: "8 AM – 12 noon" },
    "Afternoon": { icon: "sun",      hint: "12 noon – 4 PM" },
    "Evening":   { icon: "moon",     hint: "4 PM – 8 PM" }
  };
  const accessText = (r) => `${r.accessTime} (${ACCESS[r.accessTime] ? ACCESS[r.accessTime].hint : ""})`;
  const PRIORITY = {
    "Emergency": { cls: "prio-emergency", icon: "alert",      label: "Emergency",       plain: "Safety risk — handled first" },
    "High":      { cls: "prio-high",      icon: "arrow-up",   label: "High priority",   plain: "Needs attention soon" },
    "Medium":    { cls: "prio-medium",    icon: "minus",      label: "Medium priority", plain: "Should be fixed in a few days" },
    "Low":       { cls: "prio-low",       icon: "arrow-down", label: "Low priority",    plain: "Can wait a little" }
  };

  function statusBadge(status, lg) {
    const s = STATUS[status];
    return `<span class="badge ${s.cls} ${lg ? "badge-lg" : ""}">${icon(s.icon)}<span><span class="sr-only">Status: </span>${esc(status)}</span></span>`;
  }
  /** short = just "Medium" (used in tables where the column already says Priority). */
  function priorityBadge(p, lg, short) {
    const m = PRIORITY[p];
    return `<span class="badge ${m.cls} ${lg ? "badge-lg" : ""}">${icon(m.icon)}<span><span class="sr-only">Priority: </span>${esc(short ? p : m.label)}</span></span>`;
  }
  function unassignedBadge() {
    return `<span class="badge badge-unassigned">${icon("alert")}<span>No technician yet</span></span>`;
  }
  function replacementBadge() {
    return `<span class="badge badge-replacement">${icon("package")}<span>Needs replacement</span></span>`;
  }

  /** Read-only stars, e.g. ★★★★☆ "4 out of 5". */
  function stars(rating, withNumber) {
    const r = Math.round(rating * 2) / 2;
    return `<span class="stars" role="img" aria-label="${(Math.round(rating * 10) / 10)} out of 5 stars">${[1, 2, 3, 4, 5].map(i =>
      `<svg class="icon star ${i <= r ? "on" : i - 0.5 === r ? "half" : ""}" aria-hidden="true"><use href="#i-star"></use></svg>`).join("")}
      ${withNumber ? `<b>${(Math.round(rating * 10) / 10).toFixed(1)}</b>` : ""}</span>`;
  }

  /** A review quote block. */
  function reviewBlock(rv, opts) {
    opts = opts || {};
    const label = window.SYSTEM_CONFIG.review.labels[rv.rating];
    return `<figure class="review">
      <div class="review-head">${stars(rv.rating)}<strong>${esc(label)}</strong></div>
      ${rv.comment ? `<blockquote>“${esc(rv.comment)}”</blockquote>` : `<p class="muted" style="margin:6px 0 0">No comment written.</p>`}
      <figcaption>${opts.showTech ? `For ${esc(rv.technicianName)} · ` : ""}${esc(rv.tenantName)}${opts.showRequest ? ` · Request ${ref(rv.requestId)}` : ""} · ${esc(shortDate(rv.createdAt))}</figcaption>
    </figure>`;
  }

  /* ---- Dates: always written out clearly (English or Arabic) ---- */
  const isAr = () => !!(window.I18N && window.I18N.lang === "ar");
  // Arabic uses the Gregorian calendar and Western digits here, to match the rest of the app.
  const DLOC = () => isAr() ? "ar-u-nu-latn-ca-gregory" : "en-GB";
  const TLOC = () => isAr() ? "ar-u-nu-latn" : "en-US";
  /** Arabic counted noun: 1 → word, 2 → dual, 3–10 → plural, 11+ → singular. */
  function arCount(n, one, two, few) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${n} ${few}`;
    return `${n} ${one}`;
  }
  const AR_UNITS = { minute: ["دقيقة", "دقيقتان", "دقائق"], hour: ["ساعة", "ساعتان", "ساعات"], day: ["يوم", "يومان", "أيام"] };
  const unit = (n, w) => isAr() ? arCount(n, ...AR_UNITS[w]) : `${n} ${w}${n === 1 ? "" : "s"}`;

  function clock(d) { return d.toLocaleTimeString(TLOC(), { hour: "numeric", minute: "2-digit" }); }
  function fullDate(isoStr) {
    const d = new Date(isoStr);
    return d.toLocaleDateString(DLOC(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }) +
      (isAr() ? " الساعة " : " at ") + clock(d);
  }
  function shortDate(isoStr) {
    const d = new Date(isoStr);
    const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
    const sep = isAr() ? "، " : ", ";
    if (d.toDateString() === today.toDateString()) return (isAr() ? "اليوم" : "Today") + sep + clock(d);
    if (d.toDateString() === y.toDateString()) return (isAr() ? "أمس" : "Yesterday") + sep + clock(d);
    return d.toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" }) + sep + clock(d);
  }
  /** Date only, for table cells. */
  function dayDate(isoStr) {
    const d = new Date(isoStr);
    const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return isAr() ? "اليوم" : "Today";
    if (d.toDateString() === y.toDateString()) return isAr() ? "أمس" : "Yesterday";
    return d.toLocaleDateString(DLOC(), { day: "numeric", month: "short", year: "numeric" });
  }
  function timeAgo(isoStr) {
    const s = Math.round((Date.now() - Date.parse(isoStr)) / 1000);
    const ago = (t) => isAr() ? `قبل ${t}` : `${t} ago`;
    if (s < 60) return isAr() ? "الآن" : "just now";
    const m = Math.round(s / 60); if (m < 60) return ago(unit(m, "minute"));
    const h = Math.round(m / 60); if (h < 24) return ago(unit(h, "hour"));
    return ago(unit(Math.round(h / 24), "day"));
  }
  /** Milliseconds → "2 hours 15 minutes". */
  function duration(ms) {
    if (ms === null || ms === undefined) return "—";
    const mins = Math.round(ms / 60000);
    if (mins < 1) return isAr() ? "أقل من دقيقة" : "Under 1 minute";
    const h = Math.floor(mins / 60), m = mins % 60;
    if (!h) return unit(m, "minute");
    return m ? `${unit(h, "hour")}${isAr() ? " و" : " "}${unit(m, "minute")}` : unit(h, "hour");
  }
  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }
  const firstName = (full) => String(full || "").split(" ")[0];
  const initials = (full) => String(full || "?").split(" ").filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase();
  const ref = (id) => "#" + id;

  /** Sort: unresolved first, then Emergency → Low, then newest. */
  function sortRequests(list) {
    const order = window.SYSTEM_CONFIG.priorityOrder;
    return list.slice().sort((a, b) =>
      isClosed(a) - isClosed(b) ||
      order.indexOf(a.priorityLevel) - order.indexOf(b.priorityLevel) ||
      Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  }

  /** The 4-step progress bar used on tenant cards. */
  function miniProgress(status) {
    if (status === "Cancelled") return `<div class="mini-progress"><span>${icon("x")}Cancelled — no visit needed</span></div>`;
    const flow = window.SYSTEM_CONFIG.statusFlow; const at = flow.indexOf(status);
    return `<div class="mini-progress" aria-label="Step ${at + 1} of 4: ${esc(status)}">
      <span class="dots" aria-hidden="true">${flow.map((s, i) => `<span class="dot ${i <= at ? "on" : ""}"></span>`).join("")}</span>
      <span>Step ${at + 1} of 4 — ${esc(STATUS[status].plain)}</span></div>`;
  }

  /** A request summary card. role decides which details are shown. */
  function requestCard(r, role, opts) {
    opts = opts || {};
    const resolved = isClosed(r);
    const meta = [];
    meta.push(`<span>${icon("pin")}${esc(r.location)}</span>`);
    if (role !== "Tenant" && r.tenant) meta.push(`<span>${icon("home")}${esc(r.tenant.unit || "")} · ${esc(r.tenant.fullName)}</span>`);
    meta.push(`<span>${icon("calendar")}Sent ${esc(shortDate(r.submittedAt))}</span>`);
    if (role === "Property Manager") meta.push(`<span>${icon("user")}${r.technician ? esc(r.technician.fullName) : "Not assigned"}</span>`);
    if (role === "Tenant" && r.technician && !resolved) meta.push(`<span>${icon("user")}${esc(r.technician.fullName)}</span>`);
    if (role === "Technician" && !resolved) meta.push(`<span class="visit-chip">${icon((ACCESS[r.accessTime] || ACCESS["Any time"]).icon)}Visit: ${esc(accessText(r))}${r.entryPermission ? " · may enter" : ""}</span>`);

    const thumb = opts.showPhoto && r.photo
      ? `<img class="thumb" src="${esc(r.photo)}" alt="Photo sent by the tenant for request ${ref(r.id)}" loading="lazy">` : "";

    return `<article class="request-card ${resolved ? "is-resolved" : ""}" data-priority="${esc(r.priorityLevel)}" aria-labelledby="rq-${r.id}">
      <div class="cat-tile" aria-hidden="true">${icon(r.categoryIcon)}</div>
      <div class="with-thumb">
        ${thumb}
        <div>
          <h3 id="rq-${r.id}">${esc(r.categoryName)} <span class="muted" style="font-weight:400">· Request ${ref(r.id)}</span></h3>
          <div class="request-meta">${meta.join("")}</div>
          <div class="request-badges">${priorityBadge(r.priorityLevel)}${statusBadge(r.status)}${r.status === "Submitted" && role !== "Tenant" ? unassignedBadge() : ""}${r.replacement && !resolved ? replacementBadge() : ""}${r.status === "Resolved" && r.outcome === "Replaced" ? `<span class="badge status-resolved">${icon("package")}<span>Replaced</span></span>` : ""}</div>
          ${opts.showDescription ? `<p class="desc">${esc(r.description)}</p>` : ""}
          ${role === "Tenant" ? miniProgress(r.status) : ""}
        </div>
      </div>
      <div class="request-actions">
        ${opts.actionsHtml || ""}
        <a class="btn ${opts.actionsHtml ? "" : "btn-primary"}" href="#/request/${r.id}">${icon("eye")}View details<span class="sr-only"> for request ${ref(r.id)}</span></a>
      </div>
    </article>`;
  }

  /** Big 4-step progress tracker for the details page. */
  function stepper(r) {
    const flow = window.SYSTEM_CONFIG.statusFlow; const at = flow.indexOf(r.status);
    const when = {};
    (r.history || []).forEach(h => { if (h.kind === "status" && !when[h.newStatus]) when[h.newStatus] = h.changedAt; });
    return `<ol class="stepper" aria-label="Request progress">${flow.map((s, i) => {
      const state = i < at || (i === at && s === "Resolved") ? "done" : i === at ? "current" : "";
      const ic = i < at || state === "done" ? "check" : STATUS[s].icon;
      return `<li class="${state}" ${i === at ? 'aria-current="step"' : ""}>
        <span class="step-dot">${icon(ic)}</span>${esc(s)}
        <small>${when[s] ? esc(shortDate(when[s])) : i > at ? "Not yet" : ""}</small></li>`;
    }).join("")}</ol>`;
  }

  /** Status history as a vertical timeline. */
  function timeline(r) {
    const items = (r.history || []).slice().reverse().map(h => {
      let title, sub = "", dot = "", ic;
      if (h.kind === "cancelled") {
        title = `Cancelled by the tenant`; sub = `Reason: ${esc(h.reason || "")}${h.note ? " · “" + esc(h.note) + "”" : ""}`; ic = "x"; dot = "grey";
      } else if (h.kind === "replacement") {
        title = `Needs replacement: ${esc(h.item)}`; sub = `${h.note ? "“" + esc(h.note) + "” · " : ""}by ${esc(h.changedBy.fullName)}`; ic = "package"; dot = "orange";
      } else if (h.kind === "reassigned") {
        title = `Moved to ${esc(h.technicianName)}`; sub = `Previously: ${esc(h.fromName)} · by ${esc(h.changedBy.fullName)}`; ic = "repeat"; dot = "";
      } else if (h.newStatus === "Submitted") {
        title = "Request submitted"; sub = `by ${esc(h.changedBy.fullName)}`; ic = "send"; dot = "grey";
      } else if (h.newStatus === "Assigned") {
        title = `Assigned to ${esc(h.technicianName || "a technician")}`;
        sub = h.changedBy.role === "System" ? "Chosen automatically by the system" : `by ${esc(h.changedBy.fullName)} (Property Manager)`;
        ic = "user-check";
      } else if (h.newStatus === "In Progress") {
        title = "Work started — In Progress"; sub = `by ${esc(h.changedBy.fullName)}`; ic = "wrench"; dot = "teal";
      } else {
        title = `Fixed — Resolved${h.outcome ? (h.outcome === "Replaced" ? " (replaced with a new one)" : " (repaired)") : ""}`; sub = `by ${esc(h.changedBy.fullName)}`; ic = "check-circle"; dot = "green";
      }
      return `<li><span class="t-dot ${dot}" aria-hidden="true">${icon(ic)}</span>
        <strong>${title}</strong><span class="t-sub">${sub}</span><time datetime="${esc(h.changedAt)}">${esc(fullDate(h.changedAt))}</time></li>`;
    });
    return `<ol class="timeline">${items.join("")}</ol>`;
  }

  /** Empty-state box. */
  function empty(ic, title, text, actionHtml) {
    return `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHtml || ""}</div>`;
  }

  /* ---- Confirmation dialog (only for important actions) ---- */
  function confirmDialog(o) {
    return new Promise(resolve => {
      const d = document.getElementById("confirm-dialog");
      d.innerHTML = `<form method="dialog">
        <div class="d-body">
          <div class="d-icon" style="${o.tone === "success" ? "background:var(--green-100);color:var(--green-700)" : o.tone === "danger" ? "background:var(--p-emergency-bg);color:var(--p-emergency-fg)" : ""}">${icon(o.icon || "info")}</div>
          <h2 id="confirm-title" style="font-size:1.7rem">${esc(o.title)}</h2>
          <div style="font-size:1.2rem">${o.html || `<p>${esc(o.message)}</p>`}</div>
        </div>
        <div class="d-actions">
          <button class="btn" value="cancel">${icon("x")}${esc(o.cancelText || "No, go back")}</button>
          <button class="btn ${o.tone === "success" ? "btn-success" : o.tone === "danger" ? "btn-danger" : "btn-primary"}" value="ok" ${o.tone === "danger" ? "" : "autofocus"}>${icon(o.okIcon || "check")}${esc(o.okText || "Yes, continue")}</button>
        </div></form>`;
      d.setAttribute("aria-labelledby", "confirm-title");
      const done = () => { d.removeEventListener("close", done); resolve(d.returnValue === "ok"); };
      d.addEventListener("close", done);
      d.returnValue = "";
      d.showModal();
    });
  }

  /** Show a spinner on a button while something is saving (aria-busy). */
  function busy(btn, on, text) {
    if (!btn) return;
    const label = btn.querySelector("span:not(.sr-only)");
    if (on) {
      btn.dataset.label = label ? label.textContent : "";
      btn.disabled = true; btn.setAttribute("aria-busy", "true");
      if (label && text) label.textContent = text;
    } else {
      btn.disabled = false; btn.removeAttribute("aria-busy");
      if (label && btn.dataset.label) label.textContent = btn.dataset.label;
    }
  }

  /** Shrink a photo before storing it in the browser (demo storage only).
      The real server stores the original file (JPEG/PNG ≤ 5 MB). */
  function compressImage(file, maxSide) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("read"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("decode"));
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL("image/jpeg", 0.8));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const fileSize = (b) => b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1024 / 1024).toFixed(1) + " MB";

  return { esc, icon, STATUS, PRIORITY, ACCESS, accessText, isOpen, isClosed, dayDate, busy, statusBadge, priorityBadge, unassignedBadge, replacementBadge, stars, reviewBlock, fullDate, shortDate, timeAgo,
    duration, greeting, firstName, initials, ref, sortRequests, miniProgress, requestCard, stepper, timeline, empty,
    confirmDialog, compressImage, fileSize };
})();
