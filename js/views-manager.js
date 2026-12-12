/* =====================================================================
   views-manager.js — Property Manager screens (FR-10, FR-11)
   Overview dashboard · All requests · Technicians
   ===================================================================== */

window.Views = window.Views || {};

(function (V) {
  "use strict";
  const { esc, icon } = window.UI;
  const U = window.UI;
  const STATUS_KEYS = ["Submitted", "Assigned", "In Progress", "Resolved", "Cancelled"];
  const STATUS_COLOR = { "Cancelled": "var(--s-cancelled-solid)", "Submitted": "var(--s-submitted-solid)", "Assigned": "var(--s-assigned-solid)", "In Progress": "var(--s-progress-solid)", "Resolved": "var(--s-resolved-solid)" };
  const PRIO_COLOR = { "Emergency": "var(--p-emergency-solid)", "High": "var(--p-high-solid)", "Medium": "var(--p-medium-solid)", "Low": "var(--p-low-solid)" };

  /** One horizontal bar (value label always visible; hover shows a tooltip). */
  function bar(label, sub, value, max, color, href) {
    const pct = max ? Math.round((value / max) * 100) : 0;
    const tag = href ? "a" : "div";
    return `<${tag} class="bar-row" ${href ? `href="${href}" style="text-decoration:none;color:inherit"` : ""} title="${esc(label)}: ${value}">
      <span class="b-label">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ""}</span>
      <span class="bar-track" aria-hidden="true"><span class="bar-fill ${value ? "" : "zero"}" style="width:${pct}%;--bar-color:${color}"></span></span>
      <span class="b-val">${value}</span></${tag}>`;
  }

  /* ------------------------------------------------------------------
     Overview dashboard
     ------------------------------------------------------------------ */
  V.managerHome = async function (main) {
    const s = window.App.session;
    const [d, reqs] = await Promise.all([window.Api.dashboard(), window.Api.listRequests()]);
    const open = reqs.filter(U.isOpen);
    const prioCounts = window.SYSTEM_CONFIG.priorityOrder.map(p => [p, open.filter(r => r.priorityLevel === p).length]);
    const maxStatus = Math.max(1, ...STATUS_KEYS.map(k => d.byStatus[k]));
    const techs = d.technicians.slice().sort((a, b) => b.active - a.active || a.fullName.localeCompare(b.fullName));
    const maxLoad = Math.max(1, ...techs.map(t => t.active));

    // "Needs attention": unassigned, open emergencies, and open requests older than 3 days
    const attention = [];
    U.sortRequests(open).forEach(r => {
      const ageDays = (Date.now() - Date.parse(r.submittedAt)) / 86400e3;
      let why = null, ic = "alert";
      if (r.status === "Submitted") { why = r.managerAssigns ? "Type “Other” — please choose a technician" : "No technician assigned"; ic = r.managerAssigns ? "help" : "user"; }
      else if (r.replacement) { why = `Waiting for replacement: ${r.replacement.item}`; ic = "package"; }
      else if (r.priorityLevel === "Emergency") { why = `Emergency · ${r.status}`; }
      else if (ageDays > 3) { why = `Open for ${Math.floor(ageDays)} days · ${r.status}`; ic = "clock"; }
      if (why) attention.push({ r, why, ic });
    });

    const stat = (cls, ic, label, value, foot, href) => `<a class="stat ${cls}" href="${href}">
      <span class="s-label">${icon(ic)}${esc(label)}</span><div class="s-value">${value}</div><div class="s-foot">${esc(foot)}</div></a>`;

    window.App.setPage(`
      <section class="greeting" aria-labelledby="hello">
        <div class="eyebrow">Property Manager · ${esc(window.APP_CONFIG.PROPERTY_NAME)}</div>
        <h1 id="hello">${esc(U.greeting())}, <em>${esc(U.firstName(s.user.fullName))}</em>.</h1>
        <p class="lead">Here is how maintenance is going today.</p>
        <div class="hero-stats">
          <div class="hero-stat"><b>${d.openEmergencies}</b><span>Open emergenc${d.openEmergencies === 1 ? "y" : "ies"}</span></div>
          <div class="hero-stat"><b>${d.unassigned}</b><span>Waiting for a technician</span></div>
          <div class="hero-stat"><b>${open.length}</b><span>Not yet resolved</span></div>
          <div class="hero-stat"><b>${d.averageRating ? "★ " + d.averageRating.toFixed(1) : "—"}</b><span>Tenant rating (${d.reviewCount} reviews)</span></div>
        </div>
      </section>

      <section class="section" aria-labelledby="sum-title">
        <h2 id="sum-title" class="sr-only">Summary</h2>
        <div class="stat-grid">
          ${stat("total", "inbox", "Total requests", d.total, "All time", "#/manager/requests")}
          ${stat("submitted", "send", "Submitted", d.byStatus["Submitted"], "Waiting for a technician", "#/manager/requests?status=Submitted")}
          ${stat("assigned", "user-check", "Assigned", d.byStatus["Assigned"], "Technician chosen", "#/manager/requests?status=Assigned")}
          ${stat("inprogress", "wrench", "In Progress", d.byStatus["In Progress"], "Being repaired", "#/manager/requests?status=In%20Progress")}
          ${stat("resolved", "check-circle", "Resolved", d.byStatus["Resolved"], "Fixed", "#/manager/requests?status=Resolved")}
          <div class="stat response"><span class="s-label">${icon("clock")}Average response time</span>
            <div class="s-value">${esc(U.duration(d.averageResponseMs))}</div>
            <div class="s-foot">From sending to first assignment (${d.responseSampleSize} requests)</div></div>
        </div>
      </section>

      <div class="grid-2 section">
        <section class="card" aria-labelledby="st-title">
          <div class="card-title"><h2 id="st-title">Requests by status</h2></div>
          <div class="bars">${STATUS_KEYS.map(k => bar(k, U.STATUS[k].plain.replace(/^We received your request$/, "Received, no technician yet"), d.byStatus[k], maxStatus, STATUS_COLOR[k], `#/manager/requests?status=${encodeURIComponent(k)}`)).join("")}</div>
          <p class="chart-note">Press a row to see those requests.</p>
        </section>
        <section class="card" aria-labelledby="wl-title">
          <div class="card-title"><h2 id="wl-title">Active requests per technician</h2></div>
          <div class="bars">${techs.map(t => bar(t.fullName, t.categoryName, t.active, maxLoad, "var(--blue-600)", `#/manager/requests?tech=${t.id}`)).join("")}</div>
          <p class="chart-note">Active = Assigned + In Progress. New requests go to the matching technician with the fewest.</p>
        </section>
      </div>

      <div class="grid-2 section">
        <section class="card" aria-labelledby="att-title">
          <div class="card-title"><h2 id="att-title">Needs attention</h2><span class="badge prio-emergency">${icon("alert")}${attention.length}</span></div>
          ${attention.length ? `<ul class="attention-list">${attention.slice(0, 6).map(a => `<li><a href="#/request/${a.r.id}">
              <span class="cat-tile" style="width:52px;height:52px;border-radius:16px;${a.r.priorityLevel === "Emergency" ? "background:var(--p-emergency-bg);color:var(--p-emergency-fg)" : ""}" aria-hidden="true">${icon(a.ic)}</span>
              <span><span class="a-title">${U.ref(a.r.id)} · ${esc(a.r.categoryName)} — ${esc(a.r.tenant.unit || "")}</span>
              <span class="a-sub" style="display:block">${esc(a.why)}</span></span>
              ${U.priorityBadge(a.r.priorityLevel, false, true)}</a></li>`).join("")}</ul>`
            : `<p class="muted">Nothing needs attention right now.</p>`}
          <a class="btn btn-block" style="margin-top:18px" href="#/manager/requests?status=open">${icon("list")}See all unresolved requests</a>
        </section>
        <section class="card" aria-labelledby="pr-title">
          <div class="card-title"><h2 id="pr-title">Unresolved requests by priority</h2></div>
          <div class="bars">${prioCounts.map(([p, c]) => bar(p, U.PRIORITY[p].plain, c, Math.max(1, ...prioCounts.map(x => x[1])), PRIO_COLOR[p], `#/manager/requests?status=open&priority=${p}`)).join("")}</div>
          <p class="chart-note">Priority is set automatically: Emergency if a safety risk is reported, otherwise the urgency the tenant chose.</p>
        </section>
      </div>`);
  };

  /* ------------------------------------------------------------------
     All requests — searchable, filterable table
     ------------------------------------------------------------------ */
  V.managerRequests = async function (main, params, query) {
    const [reqs, techs, cats] = await Promise.all([window.Api.listRequests(), window.Api.technicians(), window.Api.categories()]);
    const all = U.sortRequests(reqs);
    const f = { q: "", status: query.get("status") || "", priority: query.get("priority") || "", cat: query.get("cat") || "", tech: query.get("tech") || "" };

    const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(l)}</option>`;
    window.App.setPage(`
      <div class="section-head">
        <div><h1 style="margin:0">All requests</h1><p>Every maintenance request at ${esc(window.APP_CONFIG.PROPERTY_NAME)}. Unresolved and most urgent first.</p></div>
      </div>
      <form class="card" id="filters" style="margin-bottom:22px" onsubmit="return false">
        <div class="toolbar" style="margin:0">
          <div class="field search"><label class="label" for="q">Search</label>
            <div class="search-wrap">${icon("search")}<input class="input" id="q" type="search" placeholder="Number, tenant, place or words"></div></div>
          <div class="field"><label class="label" for="f-status">Status</label>
            <select class="select" id="f-status">${opt("", "All statuses", f.status)}${opt("open", "All unresolved", f.status)}${opt("replacement", "Needs replacement", f.status)}${["Submitted", "Assigned", "In Progress", "Resolved", "Cancelled"].map(k => opt(k, k, f.status)).join("")}</select></div>
          <div class="field"><label class="label" for="f-priority">Priority</label>
            <select class="select" id="f-priority">${opt("", "All priorities", f.priority)}${window.SYSTEM_CONFIG.priorityOrder.map(k => opt(k, k, f.priority)).join("")}</select></div>
          <div class="field"><label class="label" for="f-cat">Type of repair</label>
            <select class="select" id="f-cat">${opt("", "All types", f.cat)}${cats.map(c => opt(c.id, c.name, f.cat)).join("")}</select></div>
          <div class="field"><label class="label" for="f-tech">Technician</label>
            <select class="select" id="f-tech">${opt("", "All technicians", f.tech)}${opt("none", "Not assigned", f.tech)}${techs.map(t => opt(t.id, t.fullName, f.tech)).join("")}</select></div>
          <button class="btn" type="button" id="clear">${icon("x")}Clear filters</button>
        </div>
      </form>
      <p id="count" role="status" style="font-weight:700"></p>
      <div id="table"></div>`);

    const $ = (s) => main.querySelector(s);
    function draw() {
      const term = f.q.trim().toLowerCase().replace(/^#/, "");
      const rows = all.filter(r =>
        (!f.status || (f.status === "open" ? U.isOpen(r) : f.status === "replacement" ? (r.replacement && U.isOpen(r)) : r.status === f.status)) &&
        (!f.priority || r.priorityLevel === f.priority) &&
        (!f.cat || r.categoryId === Number(f.cat)) &&
        (!f.tech || (f.tech === "none" ? !r.technician : r.technician && r.technician.id === Number(f.tech))) &&
        (!term || [r.id, r.categoryName, r.location, r.description, r.tenant.fullName, r.tenant.unit, r.technician ? r.technician.fullName : ""].join(" ").toLowerCase().includes(term)));
      $("#count").textContent = `Showing ${rows.length} of ${all.length} requests`;
      $("#table").innerHTML = rows.length ? `<div class="table-wrap"><table class="data">
        <caption class="sr-only">Maintenance requests</caption>
        <thead><tr><th scope="col">No. &amp; date</th><th scope="col">Problem</th><th scope="col">Tenant</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Technician</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td data-label="Number and date"><span class="ref">${U.ref(r.id)}</span><span class="cell-sub" style="white-space:nowrap">${esc(U.dayDate(r.submittedAt))}</span></td>
          <td data-label="Problem"><span class="cell-strong">${esc(r.categoryName)}</span><span class="cell-sub">${esc(r.location)}</span></td>
          <td data-label="Tenant"><span class="cell-strong">${esc(r.tenant.fullName)}</span><span class="cell-sub">${esc(r.tenant.unit || "")}</span></td>
          <td data-label="Priority">${U.priorityBadge(r.priorityLevel, false, true)}</td>
          <td data-label="Status">${U.statusBadge(r.status)}${r.replacement && U.isOpen(r) ? `<span class="cell-sub" style="margin-top:6px">${U.replacementBadge()}</span>` : ""}</td>
          <td data-label="Technician">${r.technician ? esc(r.technician.fullName) : U.unassignedBadge()}</td>
          <td><a class="btn ${r.status === "Submitted" ? "btn-primary" : ""}" href="#/request/${r.id}">${icon(r.status === "Submitted" ? "user-check" : "eye")}${r.status === "Submitted" ? "Assign" : "View"}<span class="sr-only"> request ${U.ref(r.id)}</span></a></td>
        </tr>`).join("")}</tbody></table></div>`
        : U.empty("search", "No requests match", "Try a different search word or press “Clear filters”.");
    }
    $("#q").addEventListener("input", e => { f.q = e.target.value; draw(); });
    [["#f-status", "status"], ["#f-priority", "priority"], ["#f-cat", "cat"], ["#f-tech", "tech"]].forEach(([sel, k]) =>
      $(sel).addEventListener("change", e => { f[k] = e.target.value; draw(); }));
    $("#clear").addEventListener("click", () => {
      Object.keys(f).forEach(k => { f[k] = ""; });
      $("#q").value = ""; ["#f-status", "#f-priority", "#f-cat", "#f-tech"].forEach(s => { $(s).value = ""; });
      draw();
    });
    draw();
  };

  /* ------------------------------------------------------------------
     Technicians — workload per person
     ------------------------------------------------------------------ */
  V.managerTechnicians = async function (main) {
    const [techs, reqs, cats] = await Promise.all([window.Api.technicians(), window.Api.listRequests(), window.Api.categories()]);
    const uncovered = cats.filter(c => !c.managerAssigns && !techs.some(t => t.categoryId === c.id));

    window.App.setPage(`
      <div class="section-head"><div><h1 style="margin:0">Technicians</h1>
        <p>Who is working on what. Active jobs are Assigned or In Progress.</p></div></div>
      ${uncovered.length ? `<div class="notice notice-warning" style="margin-bottom:24px">${icon("alert")}<div><h3>Repair type${uncovered.length === 1 ? "" : "s"} without a technician</h3>
        <p>${uncovered.map(c => `<strong>${esc(c.name)}</strong>`).join(", ")} — requests of this type stay <strong>Submitted</strong> until a technician is added.</p></div></div>` : ""}
      <div class="tech-grid">${techs.map(t => {
        const active = U.sortRequests(reqs.filter(r => r.technician && r.technician.id === t.id && U.isOpen(r)));
        return `<section class="card tech-card" aria-labelledby="t-${t.id}">
          <div class="t-head"><span class="avatar" aria-hidden="true">${esc(U.initials(t.fullName))}</span>
            <div><h3 id="t-${t.id}">${esc(t.fullName)}</h3><span class="muted">${esc(t.categoryName)}</span></div></div>
          <div style="display:flex;justify-content:space-between;font-weight:700"><span>Workload</span><span>${t.active} active</span></div>
          <div class="load-meter ${t.active >= 3 ? "busy" : ""}" aria-hidden="true">${[0, 1, 2, 3, 4].map(i => `<span class="${i < t.active ? "on" : ""}"></span>`).join("")}</div>
          <div class="mini-stats">
            <div><b>${t.assigned}</b><span>Assigned</span></div>
            <div><b>${t.inProgress}</b><span>In progress</span></div>
            <div><b>${t.resolved}</b><span>Resolved</span></div>
          </div>
          <div class="t-rating">${t.rating.count ? `${U.stars(t.rating.average, true)}<span class="muted">${t.rating.count} review${t.rating.count === 1 ? "" : "s"}</span>` : `<span class="muted">No reviews yet</span>`}</div>
          ${t.latestReview && t.latestReview.comment ? `<p class="t-quote">“${esc(t.latestReview.comment)}” <span class="muted">— ${esc(t.latestReview.tenantName.split(" ")[0])}</span></p>` : ""}
          <p class="muted" style="font-size:1rem;margin-bottom:12px">${icon("clock")} Last given a job: ${t.lastAssignedAt ? esc(U.timeAgo(t.lastAssignedAt)) : "never"}</p>
          ${active.length ? `<ul class="attention-list compact">${active.map(r => `<li><a href="#/request/${r.id}">
            <span><span class="a-title">${esc(r.location)}</span><span class="a-sub" style="display:block">${U.ref(r.id)} · ${esc(r.status)}</span></span>
            ${U.priorityBadge(r.priorityLevel, false, true)}</a></li>`).join("")}</ul>` : `<p class="muted" style="margin:0">No active jobs.</p>`}
        </section>`;
      }).join("")}</div>`);
  };
})(window.Views);
