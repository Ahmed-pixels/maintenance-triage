/* =====================================================================
   views-technician.js — Technician screen: My jobs (FR-07)
   Shows only requests assigned to this Technician (NFR-08).
   Status flow: Assigned → In Progress → Resolved.
   ===================================================================== */

window.Views = window.Views || {};

(function (V) {
  "use strict";
  const { esc, icon } = window.UI;
  const U = window.UI;

  V.techHome = async function (main, params, query) {
    const s = window.App.session;
    const [list, reviews] = await Promise.all([window.Api.listRequests(), window.Api.reviews()]);
    const all = U.sortRequests(list);
    const avg = reviews.length ? reviews.reduce((a, b) => a + b.rating, 0) / reviews.length : null;
    let tab = query.get("show") || "active";
    const n = (st) => all.filter(r => r.status === st).length;
    const counts = { active: n("Assigned") + n("In Progress"), Assigned: n("Assigned"), "In Progress": n("In Progress"), Resolved: n("Resolved"), Cancelled: n("Cancelled") };
    const emergencies = all.filter(r => r.priorityLevel === "Emergency" && U.isOpen(r)).length;
    const TABS = [["active", "All active"], ["Assigned", "Ready to start"], ["In Progress", "In progress"], ["Resolved", "Finished"]].concat(counts.Cancelled ? [["Cancelled", "Cancelled"]] : []);

    window.App.setPage(`
      <section class="greeting" aria-labelledby="hello">
        <div class="eyebrow">${esc(s.user.categoryName)} Technician · ${esc(window.APP_CONFIG.PROPERTY_NAME)}</div>
        <h1 id="hello">${esc(U.greeting())}, <em>${esc(U.firstName(s.user.fullName))}</em>.</h1>
        <p class="lead">${counts.active ? `You have ${counts.active} active job${counts.active === 1 ? "" : "s"}. The most urgent are at the top.` : "You have no active jobs right now."}</p>
        <div class="hero-stats">
          <div class="hero-stat"><b>${counts.Assigned}</b><span>Ready to start</span></div>
          <div class="hero-stat"><b>${counts["In Progress"]}</b><span>In progress</span></div>
          <div class="hero-stat"><b>${counts.Resolved}</b><span>Finished</span></div>
          <div class="hero-stat"><b>${avg ? "★ " + avg.toFixed(1) : "—"}</b><span>${reviews.length ? `Your rating (${reviews.length} review${reviews.length === 1 ? "" : "s"})` : "No reviews yet"}</span></div>
        </div>
      </section>
      ${emergencies ? `<div class="notice notice-danger section" style="margin-top:24px">${icon("alert")}<div><h3>${emergencies} emergency job${emergencies === 1 ? "" : "s"}</h3><p>A tenant reported a safety risk. Please deal with emergency jobs first.</p></div></div>` : ""}

      <section class="section" aria-labelledby="jobs-title">
        <div class="section-head"><div><h2 id="jobs-title">My assigned jobs</h2><p>Press “Start work” when you begin, and “Mark as fixed” when you finish.</p></div></div>
        <div class="tabs" role="tablist" aria-label="Show jobs">
          ${TABS.map(([k, l]) =>
            `<button class="tab" role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}<span class="count">${counts[k]}</span></button>`).join("")}
        </div>
        <div id="list" class="request-list"></div>
      </section>

      <section class="section card" aria-labelledby="rv-title">
        <div class="card-title"><h2 id="rv-title">What tenants say about your work</h2>${avg ? U.stars(avg, true) : ""}</div>
        ${reviews.length ? reviews.slice(0, 3).map(rv => U.reviewBlock(rv, { showRequest: true })).join("")
          : `<p class="muted" style="margin:0">When a tenant reviews a finished job, it will appear here.</p>`}
      </section>`);

    function draw() {
      const rows = all.filter(r => tab === "active" ? U.isOpen(r) : r.status === tab);
      main.querySelector("#list").innerHTML = rows.length ? rows.map(r => U.requestCard(r, "Technician", {
        showDescription: true, showPhoto: true,
        actionsHtml: r.status === "Assigned"
          ? `<button class="btn btn-primary" data-go="${r.id}" data-to="In Progress">${icon("play")}Start work</button>`
          : r.status === "In Progress"
          ? `<button class="btn btn-success" data-go="${r.id}" data-to="Resolved">${icon("check-circle")}Mark as fixed</button>` : ""
      })).join("") : U.empty("check-circle", tab === "Resolved" ? "No finished jobs yet" : "No jobs here", "New jobs appear here automatically when the system assigns them to you.");

      // Same confirmation (and outcome question) as the details page
      main.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => V.confirmStatusChange(all.find(r => r.id === Number(b.dataset.go)), b.dataset.to)));
    }

    main.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => {
      tab = b.dataset.tab;
      main.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
      draw();
    }));
    draw();
  };
})(window.Views);
