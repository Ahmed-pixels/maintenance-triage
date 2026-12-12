/* =====================================================================
   views-common.js — Screens shared by all roles:
   Login · Request details · Notifications · Access denied · Not found
   ===================================================================== */

window.Views = window.Views || {};

(function (V) {
  "use strict";
  const { esc, icon } = window.UI;
  const U = window.UI;

  /* ------------------------------------------------------------------
     Login screen (FR-01)
     ------------------------------------------------------------------ */
  const DEMO = [
    { username: "margaret", name: "Margaret Collins", role: "Tenant", cls: "role-tenant", note: "Tenant · Apartment 4B" },
    { username: "james", name: "James Okafor", role: "Technician", cls: "role-technician", note: "Technician · Plumbing" },
    { username: "sarah", name: "Sarah Mitchell", role: "Property Manager", cls: "role-manager", note: "Property Manager" }
  ];

  /** Decorative illustration for the login page (purely visual). */
  function loginArt() {
    return `<svg class="art" viewBox="0 0 560 400" role="img" aria-label="Illustration of an apartment building with a repair request moving from Submitted to Resolved">
      <defs>
        <linearGradient id="sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6fd6a1"/><stop offset="1" stop-color="#1b7447"/></linearGradient>
        <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#9cc3eb" opacity=".35"/></pattern>
      </defs>
      <circle cx="280" cy="250" r="190" fill="#13294b"/>
      <circle cx="280" cy="250" r="150" fill="none" stroke="#9cc3eb" stroke-opacity=".18" stroke-width="2"/>
      <circle cx="280" cy="250" r="110" fill="none" stroke="#9cc3eb" stroke-opacity=".14" stroke-width="2"/>
      <rect x="20" y="30" width="140" height="110" fill="url(#dots)"/>
      <circle cx="430" cy="90" r="46" fill="url(#sun)"/>
      <!-- building -->
      <rect x="200" y="110" width="150" height="240" rx="10" fill="#1d3a66"/>
      <rect x="200" y="110" width="150" height="22" rx="10" fill="#2160a8"/>
      ${[0,1,2,3,4].map(r => [0,1,2].map(c => {
        const lit = (r * 3 + c) % 4 === 1 || (r === 2 && c === 2);
        return `<rect x="${218 + c * 42}" y="${148 + r * 38}" width="28" height="24" rx="4" fill="${lit ? "#e9d3ad" : "#2b4f85"}"/>`;
      }).join("")).join("")}
      <rect x="255" y="318" width="40" height="32" rx="4" fill="#0b1f3a"/>
      <!-- small house -->
      <path d="M362 350 V262 l52 -40 l52 40 V350 Z" fill="#c6dcf4"/>
      <path d="M352 266 l62 -50 l62 50" fill="none" stroke="#e3eefa" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="398" y="300" width="32" height="50" rx="4" fill="#2160a8"/>
      <!-- tree -->
      <rect x="134" y="300" width="8" height="50" fill="#0b1f3a"/>
      <circle cx="138" cy="290" r="30" fill="#23905a"/><circle cx="124" cy="304" r="18" fill="#1b7447"/>
      <!-- ground -->
      <path d="M40 350 Q280 330 520 350" stroke="#9cc3eb" stroke-opacity=".5" stroke-width="3" fill="none"/>
      <!-- status chips -->
      <path d="M118 120 C 160 60, 230 60, 300 64 S 420 150, 470 190" fill="none" stroke="#e9d3ad" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>
      <g font-family="Atkinson Hyperlegible, Arial" font-size="15" font-weight="700">
        <rect x="40" y="104" width="128" height="38" rx="19" fill="#fff"/><circle cx="62" cy="123" r="7" fill="#7b8ba3"/><text x="76" y="128" fill="#0b1f3a">Submitted</text>
        <rect x="246" y="44" width="118" height="38" rx="19" fill="#fff"/><circle cx="268" cy="63" r="7" fill="#2f6fbf"/><text x="282" y="68" fill="#0b1f3a">Assigned</text>
        <rect x="430" y="176" width="116" height="38" rx="19" fill="#ddf3e6"/><circle cx="452" cy="195" r="9" fill="#1b7447"/>
        <path d="M447 195 l4 4 l7 -8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/><text x="468" y="200" fill="#124f31">Resolved</text>
      </g>
    </svg>`;
  }

  V.login = async function (main) {
    const f = window.App.takeFlash();
    main.innerHTML = `
    <div class="login-page">
      <section class="login-art" aria-label="About this service">
        <div class="brand"><svg class="brand-mark" aria-hidden="true"><use href="#i-brand"></use></svg>
          <span class="brand-text"><strong>Maintenance Triage</strong><span>${esc(window.APP_CONFIG.PROPERTY_NAME)}</span></span></div>
        <div>
          <h1>Home repairs, <em>made simple.</em></h1>
          <p class="lead">Tell us what needs fixing. We will send the right technician and keep you informed at every step.</p>
        </div>
        ${loginArt()}
        <ol class="login-steps">
          <li><b>1</b>Describe the problem and add a photo if you like.</li>
          <li><b>2</b>Urgent and unsafe problems go to the top of the list.</li>
          <li><b>3</b>Follow progress until the job is done.</li>
        </ol>
      </section>

      <section class="login-form-side">
        <div class="login-box">
          <div class="tool-row login-tools">${window.Speech.readButton()}${window.I18N.toggleButton()}</div>
          ${f ? `<div class="flash ${f.type === "error" ? "error" : ""}" role="status" style="margin:0 0 24px">${icon(f.type === "error" ? "alert" : "check-circle")}<span>${esc(f.text)}</span></div>` : ""}
          <h2 id="login-title">Log in to your account</h2>
          <p class="lead">Please enter the username and password given to you by the property office.</p>
          <div id="login-error" role="alert"></div>
          <form id="login-form" novalidate aria-labelledby="login-title">
            <div class="field" id="f-username">
              <label class="label" for="username">Username</label>
              <input class="input" id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" aria-describedby="err-username">
              <div class="field-error" id="err-username">${icon("alert")}<span>Please enter your username.</span></div>
            </div>
            <div class="field" id="f-password">
              <label class="label" for="password">Password</label>
              <div class="pw-wrap">
                <input class="input" id="password" name="password" type="password" autocomplete="current-password" aria-describedby="err-password">
                <button type="button" class="btn btn-ghost pw-toggle" aria-pressed="false" data-pw>${icon("eye")}<span>Show</span></button>
              </div>
              <div class="field-error" id="err-password">${icon("alert")}<span>Please enter your password.</span></div>
            </div>
            <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:28px">${icon("arrow-right")}<span>Log in</span></button>
          </form>

          <div class="demo-accounts">
            <h3>${icon("info")}Demo accounts for the presentation</h3>
            <p class="muted" style="font-size:1.05rem">Press a name to log in straight away. Every demo password is <strong>${esc(window.MOCK_SEED.DEMO_PASSWORD)}</strong>.</p>
            <div class="demo-grid">
              ${DEMO.map(d => `<button type="button" class="demo-btn ${d.cls}" data-demo="${d.username}">
                <span class="avatar" aria-hidden="true">${esc(U.initials(d.name))}</span>
                <span><strong>${esc(d.name)}</strong><span>${esc(d.note)} · username “${esc(d.username)}”</span></span>
                ${icon("chevron-right")}</button>`).join("")}
            </div>
            <details style="margin-top:16px;font-size:1.05rem">
              <summary style="cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center">Show all other demo usernames</summary>
              <p class="muted" style="margin-top:8px">Tenants: harold, fatima, robert.<br>Technicians: khalid (Plumbing), maria &amp; yusuf (Electrical), daniel (Heating &amp; Cooling), noura (Appliances), tom (Doors, Windows &amp; Locks), ali (General Repairs).</p>
            </details>
          </div>
        </div>
      </section>
    </div>`;

    const form = main.querySelector("#login-form");
    const errBox = main.querySelector("#login-error");
    const pwBtn = main.querySelector("[data-pw]");
    pwBtn.addEventListener("click", () => {
      const pw = main.querySelector("#password");
      const show = pw.type === "password";
      pw.type = show ? "text" : "password";
      pwBtn.setAttribute("aria-pressed", String(show));
      pwBtn.querySelector("span").textContent = show ? "Hide" : "Show";
    });

    async function doLogin(username, password) {
      errBox.innerHTML = "";
      ["username", "password"].forEach(k => main.querySelector("#f-" + k).classList.remove("has-error"));
      let bad = false;
      if (!username.trim()) { main.querySelector("#f-username").classList.add("has-error"); bad = true; }
      if (!password) { main.querySelector("#f-password").classList.add("has-error"); bad = true; }
      if (bad) { main.querySelector(".has-error .input").focus(); return; }
      const btn = form.querySelector("[type=submit]");
      U.busy(btn, true, "Checking…");
      try {
        const data = await window.Api.login(username, password);
        window.App.onLogin(data);
      } catch (e) {
        const left = e.attemptsLeft ? ` You have ${e.attemptsLeft} ${e.attemptsLeft === 1 ? "try" : "tries"} left before the account is locked for 15 minutes.` : "";
        errBox.innerHTML = `<div class="notice notice-danger" style="margin-bottom:20px">${icon(e.status === 423 ? "lock" : "alert")}
          <div><h3>${e.status === 423 ? "Account locked" : "We could not log you in"}</h3><p>${esc(e.message + left)}</p></div></div>`;
        U.busy(btn, false);
        main.querySelector("#password").value = "";
        main.querySelector("#password").focus();
      }
    }

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      doLogin(form.username.value, form.password.value);
    });
    main.querySelectorAll("[data-demo]").forEach(b => b.addEventListener("click", () => {
      form.username.value = b.dataset.demo;
      form.password.value = window.MOCK_SEED.DEMO_PASSWORD;
      doLogin(b.dataset.demo, window.MOCK_SEED.DEMO_PASSWORD);
    }));
  };

  /* ------------------------------------------------------------------
     Request details — used by all three roles (FR-07, FR-08, FR-11)
     ------------------------------------------------------------------ */
  V.requestDetails = async function (main, params) {
    const s = window.App.session;
    const r = await window.Api.getRequest(params[0]);
    const back = {
      "Tenant": ["#/tenant/requests", "Back to my requests"],
      "Technician": ["#/tech", "Back to my jobs"],
      "Property Manager": ["#/manager/requests", "Back to all requests"]
    }[s.role];

    const facts = [
      ["pin", "Where", esc(r.location)],
      ["calendar", "Sent on", esc(U.fullDate(r.submittedAt))],
      ["clock", "Urgency chosen by tenant", esc(r.urgency)],
      ["shield", "Safety risk reported", r.safetyRisk ? "<span style='color:var(--p-emergency-fg)'>Yes</span>" : "No"],
      ["flag", "Priority (set by the system)", U.priorityBadge(r.priorityLevel)],
      ["user", "Technician", r.technician ? esc(r.technician.fullName) : "<span style='color:var(--p-high-fg)'>Not assigned yet</span>"]
    ];
    if (s.role !== "Tenant") facts.splice(1, 0, ["home", "Tenant", `${esc(r.tenant.fullName)} · ${esc(r.tenant.unit || "")}`]);
    facts.push([U.ACCESS[r.accessTime] ? U.ACCESS[r.accessTime].icon : "clock", "Best time to visit", esc(U.accessText(r))]);
    facts.push(["door", "May enter if the tenant is out", r.entryPermission ? "Yes, with the building key" : "No — call the tenant first"]);
    if (r.accessNote) facts.push(["message", "Note for the technician", `“${esc(r.accessNote)}”`]);
    if (r.status === "Resolved" && r.outcome) facts.push(["check-circle", "How it was fixed", r.outcome === "Replaced" ? "Replaced with a new one" : "Repaired"]);
    if (s.role === "Property Manager") facts.push(["clock", "Response time", r.firstAssignedAt ? esc(U.duration(Date.parse(r.firstAssignedAt) - Date.parse(r.submittedAt))) : "Waiting"]);

    const replacementNote = r.replacement ? `
      <div class="notice ${r.status === "Resolved" ? "notice-success" : "notice-warning"}" style="margin-top:22px">${icon("package")}<div>
        <h3>${r.status === "Resolved" ? "Replaced" : "Needs replacement"}: ${esc(r.replacement.item)}</h3>
        ${r.replacement.note ? `<p>“${esc(r.replacement.note)}”</p>` : ""}
        <p style="font-size:1rem">Reported by ${esc(r.replacement.reportedBy)} · ${esc(U.shortDate(r.replacement.reportedAt))}</p></div></div>` : "";

    // The review card (shown to Technician and Manager; the Tenant sees it in the side panel)
    const reviewCard = r.review && s.role !== "Tenant" ? `
      <section class="card" aria-labelledby="rev-title">
        <h2 id="rev-title">Tenant's review</h2>${U.reviewBlock(r.review)}</section>` : "";

    const html = `
      <a class="back-link" href="${back[0]}">${icon("arrow-left")}${esc(back[1])}</a>
      <div class="detail-head">
        <div>
          <div class="ref">Request ${U.ref(r.id)}</div>
          <h1 style="margin:4px 0 12px">${r.managerAssigns ? "Other problem" : esc(r.categoryName) + " problem"}</h1>
          <div class="request-badges">${U.statusBadge(r.status, true)}${U.priorityBadge(r.priorityLevel, true)}${r.replacement && r.status !== "Resolved" ? U.replacementBadge() : ""}</div>
        </div>
      </div>

      ${r.status === "Cancelled" ? `<div class="notice cancelled-notice">${icon("x")}<div>
          <h3>${s.role === "Tenant" ? "You cancelled this request" : "The tenant cancelled this request"}</h3>
          <p>Reason: <strong>${esc(r.cancelReason || "")}</strong>${r.cancelNote ? ` — “${esc(r.cancelNote)}”` : ""}</p>
          <p style="font-size:1rem">${esc(U.fullDate(r.updatedAt))}. No visit is needed.</p></div></div>`
      : `<section class="card" aria-labelledby="prog-title">
        <h2 id="prog-title" class="sr-only">Progress</h2>
        ${U.stepper(r)}
        <p style="text-align:center;margin:22px 0 0;font-size:1.2rem"><strong>Now:</strong> ${esc(U.STATUS[r.status][{ "Technician": "tech", "Property Manager": "mgr" }[s.role] || "plain"])}${r.replacement && r.status !== "Resolved" ? " — waiting for a replacement" : ""}.</p>
      </section>`}

      <div class="detail-grid section" style="margin-top:24px">
        <div>
          <section class="card" aria-labelledby="about-title">
            <h2 id="about-title">About the problem</h2>
            <dl class="facts">${facts.map(f => `<div><dt>${icon(f[0])}${f[1]}</dt><dd>${f[2]}</dd></div>`).join("")}</dl>
            ${replacementNote}
            <h3 style="margin-top:26px">Description</h3>
            <div class="description-box">${esc(r.description)}</div>
            <h3 style="margin-top:26px">Photo</h3>
            ${r.photo ? `<figure class="photo-frame" style="margin:0"><img src="${esc(r.photo)}" alt="Photo of the problem sent by the tenant"><figcaption>${icon("camera")} Photo sent with the request</figcaption></figure>`
              : `<p class="muted">No photo was added to this request.</p>`}
          </section>
          ${reviewCard}
          <section class="card" aria-labelledby="hist-title">
            <h2 id="hist-title">History</h2>
            <p class="muted">Every change to this request, newest first.</p>
            ${U.timeline(r)}
          </section>
        </div>
        <aside id="side-panel">${sidePanel(r, s)}</aside>
      </div>`;

    window.App.setPage(html);
    bindSidePanel(main, r, s);
  };

  /* ------------------------------------------------------------------
     Shared: confirm and save a Technician's status change.
     Used by the details page and the job list. Returns true if saved.
     ------------------------------------------------------------------ */
  V.confirmStatusChange = async function (r, to) {
    const resolving = to === "Resolved";
    const outcomeHtml = resolving ? `
      <fieldset style="margin-top:6px"><legend style="font-weight:700;margin-bottom:10px">How was it fixed?</legend>
        <div class="choice-grid" style="grid-template-columns:1fr">
          <label class="choice"><input type="radio" name="outcome" value="Repaired" ${r.replacement ? "" : "checked"}>
            <span class="tile"><span class="tile-icon">${icon("wrench")}</span><span>Repaired<small>The old part was fixed.</small></span><span class="check">${icon("check")}</span></span></label>
          <label class="choice"><input type="radio" name="outcome" value="Replaced" ${r.replacement ? "checked" : ""}>
            <span class="tile"><span class="tile-icon">${icon("package")}</span><span>Replaced with a new one<small>${r.replacement ? esc(r.replacement.item) : "A new part or item was fitted."}</small></span><span class="check">${icon("check")}</span></span></label>
        </div></fieldset>` : "";
    const ok = await U.confirmDialog({
      title: to === "In Progress" ? "Start work on this job?" : "Is the problem fixed?",
      html: `<p>Request <strong>${U.ref(r.id)}</strong> — ${esc(r.categoryName)}, ${esc(r.tenant.unit || "")}, ${esc(r.location)}.</p>
             <p>The status will change from <strong>${esc(r.status)}</strong> to <strong>${esc(to)}</strong>, and ${esc(r.tenant.fullName)} will be notified.</p>${outcomeHtml}`,
      icon: resolving ? "check-circle" : "play", tone: resolving ? "success" : "",
      okText: to === "In Progress" ? "Yes, start work" : "Yes, it is fixed", okIcon: resolving ? "check" : "play"
    });
    if (!ok) return false;
    const picked = document.querySelector("#confirm-dialog input[name=outcome]:checked");
    const outcome = resolving ? (picked ? picked.value : "Repaired") : undefined;
    try {
      await window.Api.updateStatus(r.id, to, outcome);
      window.App.flash(`Saved. Request ${U.ref(r.id)} is now “${to}”${resolving ? ` (${outcome.toLowerCase()})` : ""}. ${r.tenant.fullName} has been notified.`);
    } catch (e) { window.App.flash(e.message, "error"); }
    window.App.render();
    return true;
  };

  const RATING_LABELS = window.SYSTEM_CONFIG.review.labels;

  /** Right-hand panel: different for each role. */
  function sidePanel(r, s) {
    if (s.role === "Technician") {
      if (r.status === "Assigned") return `<section class="card action-panel" aria-labelledby="act-title">
        <h2 id="act-title">Next step</h2>
        <p class="next-step-note">${icon("info")}<span>When you begin the repair, press the button below. The tenant will be told that work has started.</span></p>
        <button class="btn btn-primary btn-lg btn-block" data-status="In Progress">${icon("play")}Start work</button>
        <p class="muted" style="margin:14px 0 0;font-size:1rem;text-align:center">Changes the status to <strong>In Progress</strong></p></section>`;
      if (r.status === "In Progress") return `<section class="card action-panel" aria-labelledby="act-title">
        <h2 id="act-title">Next step</h2>
        <p class="next-step-note">${icon("info")}<span>${r.replacement ? `When the new ${esc(r.replacement.item.toLowerCase())} is fitted, press the button below.` : "When the problem is fixed, press the button below. The tenant will be told the job is finished."}</span></p>
        <button class="btn btn-success btn-lg btn-block" data-status="Resolved">${icon("check-circle")}Mark as fixed</button>
        <p class="muted" style="margin:14px 0 0;font-size:1rem;text-align:center">Changes the status to <strong>Resolved</strong></p>
        ${r.replacement ? `<div class="notice notice-warning" style="margin-top:18px;font-size:1.05rem">${icon("package")}<div><h3>Replacement reported</h3><p>${esc(r.replacement.item)}</p></div></div>`
        : `<details class="expander" id="repl">
          <summary>${icon("package")}It can't be repaired — needs replacement</summary>
          <form class="exp-body" id="repl-form" novalidate>
            <p class="muted" style="font-size:1.05rem">Tell the tenant and the property manager what must be replaced. The job stays <strong>In Progress</strong> until the new part is fitted.</p>
            <div class="field" id="f-item"><label class="label" for="repl-item">What needs to be replaced? <span class="req-tag">Required</span></label>
              <input class="input" id="repl-item" maxlength="120" placeholder="For example: Kitchen tap" aria-describedby="err-item">
              <div class="field-error" id="err-item">${icon("alert")}<span>Please write what needs to be replaced, for example “Kitchen tap”.</span></div></div>
            <div class="field"><label class="label" for="repl-note">Note <span class="opt-tag">Optional</span></label>
              <textarea class="textarea" id="repl-note" maxlength="500" style="min-height:110px" placeholder="For example: The new tap has been ordered and will be fitted on Tuesday."></textarea>
              ${window.Speech.micButton("repl-note")}</div>
            <div id="repl-error" role="alert"></div>
            <button class="btn btn-primary btn-block" type="submit" style="margin-top:16px">${icon("send")}Send replacement report</button>
          </form></details>`}
        </section>`;
      if (r.status === "Cancelled") return `<section class="card"><div class="notice cancelled-notice">${icon("x")}<div><h3>Job cancelled</h3><p>The tenant cancelled this request before work started. You do not need to visit.</p></div></div></section>`;
      return `<section class="card"><div class="notice notice-success">${icon("check-circle")}<div><h3>Job finished</h3><p>This request is Resolved${r.outcome ? ` (${r.outcome.toLowerCase()})` : ""}. No more action is needed.</p></div></div></section>`;
    }

    if (s.role === "Property Manager") {
      if (r.status === "Cancelled") return `<section class="card"><h2>Assignment</h2><div class="notice cancelled-notice">${icon("x")}<div><h3>Cancelled</h3><p>The tenant cancelled this request${r.technician ? `, so ${esc(r.technician.fullName)} no longer needs to visit` : ""}. No changes are needed.</p></div></div></section>`;
      if (r.status === "Resolved") return `<section class="card"><h2>Assignment</h2><div class="notice notice-success">${icon("check-circle")}<div><h3>Finished</h3><p>Fixed by ${esc(r.technician ? r.technician.fullName : "—")}${r.outcome ? ` (${r.outcome.toLowerCase()})` : ""}. No changes are needed.</p></div></div></section>`;
      const list = r.eligibleTechnicians || [];
      if (!list.length) return `<section class="card action-panel"><h2>Assignment</h2>
        <div class="notice notice-warning">${icon("alert")}<div><h3>No matching technician</h3>
        <p>No technician handles <strong>${esc(r.categoryName)}</strong> yet, so this request is waiting as <strong>Submitted</strong>. Add a technician for this repair type in the back office, then assign it here.</p></div></div></section>`;
      return `<section class="card action-panel" aria-labelledby="as-title">
        <h2 id="as-title">${r.technician ? "Change technician" : "Assign a technician"}</h2>
        <p class="next-step-note">${icon("info")}<span>${r.managerAssigns
          ? "The tenant chose <strong>Other</strong>, so the system did not pick anyone. Read the description and choose the technician who fits best."
          : `Only technicians who handle <strong>${esc(r.categoryName)}</strong> are shown.`} The number is how many active jobs they have now.</span></p>
        <form id="assign-form"><fieldset><legend class="sr-only">Choose a technician</legend>
          <div class="tech-options">${list.map(t => `<label class="choice">
            <input type="radio" name="tech" value="${t.id}" data-name="${esc(t.fullName)}" ${r.technician && r.technician.id === t.id ? "checked" : ""}>
            <span class="tile"><span class="tile-icon">${icon("user")}</span><span>${esc(t.fullName)}
              <small>${r.managerAssigns ? esc(t.categoryName) + " · " : ""}${t.active} active job${t.active === 1 ? "" : "s"}${t.rating && t.rating.count ? ` · ★ ${t.rating.average.toFixed(1)}` : ""}${r.technician && r.technician.id === t.id ? " · current" : ""}</small></span>
              <span class="check">${icon("check")}</span></span></label>`).join("")}</div>
          <div id="assign-error" role="alert"></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:18px">${icon("user-check")}${r.technician ? "Save new technician" : "Assign technician"}</button>
        </fieldset></form></section>`;
    }

    // Tenant
    if (r.status === "Resolved") {
      if (r.review) return `<section class="card action-panel"><h2>Your review</h2>
        <p style="font-size:1.15rem">Thank you! ${esc(r.technician ? r.technician.fullName.split(" ")[0] : "The technician")} can see your review.</p>
        ${U.reviewBlock(r.review)}
        <a class="btn btn-block" style="margin-top:18px" href="#/tenant/new">${icon("plus")}Report another problem</a></section>`;
      return `<section class="card action-panel" aria-labelledby="rv-title">
        <h2 id="rv-title">How did ${esc(r.technician ? r.technician.fullName.split(" ")[0] : "the technician")} do?</h2>
        <p style="font-size:1.1rem">Your review helps the property manager keep the service good. It takes a few seconds.</p>
        <form id="review-form" novalidate>
          <fieldset id="f-rating"><legend class="label">Choose a rating <span class="req-tag">Required</span></legend>
            <div class="rating-input">${[1, 2, 3, 4, 5].map(n => `<label class="choice"><input type="radio" name="rating" value="${n}">
              <span class="tile"><span class="star-row" aria-hidden="true">${icon("star")}</span><b>${n}</b><small>${esc(RATING_LABELS[n])}</small></span></label>`).join("")}</div>
            <div class="field-error" id="err-rating">${icon("alert")}<span>Please choose a rating from 1 to 5.</span></div>
          </fieldset>
          <div class="field" style="margin-top:18px"><label class="label" for="rv-comment">Anything you would like to add? <span class="opt-tag">Optional</span></label>
            <textarea class="textarea" id="rv-comment" maxlength="${window.SYSTEM_CONFIG.review.commentMax}" style="min-height:110px" placeholder="For example: He was on time and very polite."></textarea>
            ${window.Speech.micButton("rv-comment")}</div>
          <div id="rv-error" role="alert"></div>
          <button class="btn btn-success btn-lg btn-block" type="submit" style="margin-top:16px">${icon("send")}Send my review</button>
        </form></section>`;
    }
    if (r.status === "Cancelled") return `<section class="card action-panel"><h2>Cancelled</h2>
      <p style="font-size:1.15rem">This request is closed. If the problem comes back, please send a new request.</p>
      <a class="btn btn-primary btn-block" href="#/tenant/new">${icon("plus")}Report a problem</a></section>`;
    const cancelBox = r.canCancel ? `<div class="cancel-box">
        <p class="muted" style="font-size:1.05rem;margin:0 0 10px">Not needed any more? You can cancel until work starts.</p>
        <button class="btn btn-danger-outline btn-block" type="button" data-cancel>${icon("x")}Cancel this request</button></div>` : "";
    const next = {
      "Submitted": r.technician ? "" : (r.managerAssigns
        ? "You chose “Other”, so the property manager will read your description and choose the right technician."
        : "We are finding the right technician for this type of repair. The property manager can see your request."),
      "Assigned": `${r.technician ? esc(r.technician.fullName) : "Your technician"} has been chosen and will start the work. You will get a notification when work begins.`,
      "In Progress": r.replacement
        ? `${r.technician ? esc(r.technician.fullName) : "Your technician"} found that the ${esc(r.replacement.item.toLowerCase())} must be replaced. You will get a notification when the new one is fitted.`
        : `${r.technician ? esc(r.technician.fullName) : "Your technician"} is working on the problem. You will get a notification when it is fixed.`
    }[r.status];
    return `<section class="card action-panel"><h2>What happens next?</h2><p style="font-size:1.2rem">${next}</p>
      ${r.priorityLevel === "Emergency" ? `<div class="notice notice-danger" style="margin-bottom:18px">${icon("alert")}<div><h3>Emergency</h3><p>If anyone is in immediate danger, call <strong>911</strong>.</p></div></div>` : ""}
      <a class="btn btn-block" href="#/tenant/new">${icon("plus")}Report another problem</a>${cancelBox}</section>`;
  }

  /** Buttons and forms inside the side panel. */
  function bindSidePanel(main, r, s) {
    main.querySelectorAll("[data-status]").forEach(btn => btn.addEventListener("click", () => V.confirmStatusChange(r, btn.dataset.status)));
    window.Speech.bindMics(main);

    // Tenant: cancel before work starts
    const cb = main.querySelector("[data-cancel]");
    if (cb) cb.addEventListener("click", () => confirmCancel(r));

    // Technician: report that something must be replaced
    const rf = main.querySelector("#repl-form");
    if (rf) rf.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const item = rf.querySelector("#repl-item").value.trim();
      const fi = rf.querySelector("#f-item");
      fi.classList.toggle("has-error", item.length < 2);
      if (item.length < 2) { rf.querySelector("#repl-item").focus(); return; }
      const sb = rf.querySelector("[type=submit]"); U.busy(sb, true);
      try {
        await window.Api.reportReplacement(r.id, item, rf.querySelector("#repl-note").value);
        window.App.flash(`Saved. Replacement reported for request ${U.ref(r.id)}: ${item}. ${r.tenant.fullName} and the property manager have been told.`);
        window.App.render();
      } catch (e) {
        U.busy(sb, false);
        rf.querySelector("#repl-error").innerHTML = `<div class="field-error" style="display:flex">${icon("alert")}<span>${esc(e.message)}</span></div>`;
      }
    });

    // Tenant: review the technician
    const vf = main.querySelector("#review-form");
    if (vf) vf.addEventListener("change", () => main.querySelector("#f-rating").classList.remove("has-error"));
    if (vf) vf.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const picked = vf.querySelector("input[name=rating]:checked");
      if (!picked) { main.querySelector("#f-rating").classList.add("has-error"); vf.querySelector("input[name=rating]").focus(); return; }
      const btn = vf.querySelector("[type=submit]"); U.busy(btn, true);
      try {
        await window.Api.submitReview(r.id, Number(picked.value), vf.querySelector("#rv-comment").value);
        window.App.flash(`Thank you! Your ${picked.value}-star review has been sent.`);
        window.App.render();
      } catch (e) {
        U.busy(btn, false);
        vf.querySelector("#rv-error").innerHTML = `<div class="field-error" style="display:flex">${icon("alert")}<span>${esc(e.message)}</span></div>`;
      }
    });

    // Manager: assign / change technician
    const form = main.querySelector("#assign-form");
    if (form) form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const err = main.querySelector("#assign-error");
      const picked = form.querySelector("input[name=tech]:checked");
      if (!picked) { err.innerHTML = `<div class="field-error" style="display:flex">${icon("alert")}<span>Please choose a technician first.</span></div>`; return; }
      if (r.technician && Number(picked.value) === r.technician.id) {
        err.innerHTML = `<div class="field-error" style="display:flex">${icon("alert")}<span>This technician is already assigned. Choose a different one to make a change.</span></div>`; return;
      }
      const name = picked.dataset.name;
      const ok = await U.confirmDialog({ title: r.technician ? "Change the technician?" : "Assign this technician?",
        html: `<p>Request <strong>${U.ref(r.id)}</strong> will be given to <strong>${esc(name)}</strong>.</p><p>The tenant and the technician${r.technician ? "s" : ""} will be notified.</p>`,
        icon: "user-check", okText: "Yes, assign", okIcon: "user-check" });
      if (!ok) return;
      try {
        await window.Api.reassign(r.id, Number(picked.value));
        window.App.flash(`Saved. Request ${U.ref(r.id)} is now assigned to ${name}. Everyone involved has been notified.`);
      } catch (e) { window.App.flash(e.message, "error"); }
      window.App.render();
    });
  }

  /** Tenant: ask why, confirm, then cancel the request. */
  async function confirmCancel(r) {
    const reasons = window.SYSTEM_CONFIG.cancelReasons;
    const ok = await U.confirmDialog({
      title: "Cancel this request?", icon: "x",
      html: `<p>Request <strong>${U.ref(r.id)}</strong> — ${esc(r.categoryName)}, ${esc(r.location)}.</p>
        <p>${r.technician ? `${esc(r.technician.fullName)} will be told that the visit is not needed.` : "No technician has been chosen yet."} This cannot be undone, but you can always send a new request.</p>
        <fieldset style="margin-top:6px"><legend style="font-weight:700;margin-bottom:10px">Why are you cancelling?</legend>
          <div class="choice-grid" style="grid-template-columns:1fr">${reasons.map((x, i) => `<label class="choice"><input type="radio" name="reason" value="${esc(x)}" ${i === 0 ? "checked" : ""}>
            <span class="tile"><span>${esc(x)}</span><span class="check">${icon("check")}</span></span></label>`).join("")}</div></fieldset>
        <label class="label" for="cancel-note" style="margin-top:14px">Note <span class="opt-tag">Optional</span></label>
        <input class="input" id="cancel-note" maxlength="300" placeholder="For example: My son fixed it.">`,
      cancelText: "No, keep it", okText: "Yes, cancel it", okIcon: "x", tone: "danger"
    });
    if (!ok) return;
    const reason = (document.querySelector("#confirm-dialog input[name=reason]:checked") || {}).value || reasons[0];
    const note = (document.querySelector("#cancel-note") || {}).value || "";
    try {
      await window.Api.cancelRequest(r.id, reason, note);
      window.App.flash(`Request ${U.ref(r.id)} has been cancelled.${r.technician ? ` ${r.technician.fullName} has been told.` : ""}`);
    } catch (e) { window.App.flash(e.message, "error"); }
    window.App.render();
  }

  /* ------------------------------------------------------------------
     Notifications (FR-09) — copies of the emails the system sends.
     ------------------------------------------------------------------ */
  V.notifications = async function (main) {
    const list = await window.Api.notifications();
    const unread = list.filter(n => !n.read).length;
    const ic = (n) => n.eventType === "assignment" ? ["user-check", ""] : n.eventType === "replacement" ? ["package", "orange"] : n.eventType === "review" ? ["star", "gold"] : n.eventType === "cancelled" ? ["x", ""] :
      /fixed|Resolved/.test(n.title) ? ["check-circle", "green"] : /started|In Progress/.test(n.title) ? ["wrench", "teal"] : ["bell", ""];

    window.App.setPage(`
      <div class="section-head">
        <div><h1 style="margin:0">Notifications</h1>
          <p>${unread ? `You have <strong>${unread} new notification${unread === 1 ? "" : "s"}</strong>.` : "You are all caught up."}</p></div>
        ${unread ? `<button class="btn" type="button" id="read-all">${icon("check")}Mark all as read</button>` : ""}
      </div>
      <div class="notice" style="margin-bottom:22px">${icon("mail")}<div><p>We also send each of these messages to your email address.${window.APP_CONFIG.API_MODE === "mock" ? ' <span class="muted">(Demo: emails are simulated and not actually sent.)</span>' : ""}</p></div></div>
      ${list.length ? `<ul class="notif-list">${list.map(n => {
        const [i, c] = ic(n);
        return `<li class="notif ${n.read ? "" : "unread"}">
          <span class="n-icon ${c}" aria-hidden="true">${icon(i)}</span>
          <div><h3>${esc(n.title)} ${n.read ? "" : '<span class="new-dot">New</span>'}</h3>
            <p>${esc(n.message)}</p>
            <div class="n-meta"><span>${icon("clock")} ${esc(U.shortDate(n.createdAt))}</span>
              <span class="email-tag">${icon("mail")} Email to ${esc(n.email)} — ${esc(n.deliveryStatus)}</span></div></div>
          <a class="btn" href="#/request/${n.requestId}" data-read="${n.id}">${icon("eye")}Open request ${U.ref(n.requestId)}</a>
        </li>`;
      }).join("")}</ul>` : U.empty("bell", "No notifications yet", "When something changes on one of your requests, you will see it here.")}`);

    const ra = main.querySelector("#read-all");
    if (ra) ra.addEventListener("click", async () => {
      await window.Api.markAllRead();
      window.App.flash("All notifications are marked as read.");
      window.App.render();
    });
    main.querySelectorAll("[data-read]").forEach(a => a.addEventListener("click", () => { window.Api.markRead(a.dataset.read); }));
  };

  /* ------------------------------------------------------------------
     Access denied (FR-12) and Not found
     ------------------------------------------------------------------ */
  V.accessDenied = function (role) {
    return `<div class="card" style="text-align:center;padding:56px 28px;max-width:720px;margin:0 auto">
      <div class="big-check" style="width:110px;height:110px;margin:0 auto 20px;border-radius:50%;display:grid;place-items:center;background:var(--p-emergency-bg);color:var(--p-emergency-fg)">${icon("lock", "icon-xl")}</div>
      <h1>Access denied</h1>
      <p style="font-size:1.25rem">This page is not available for your account${role ? ` (${esc(role)})` : ""}.</p>
      <a class="btn btn-primary btn-lg" href="${window.App.homeFor(role)}">${icon("home")}Go to my home page</a></div>`;
  };
  V.notFound = function (title, text) {
    return `<div class="card" style="text-align:center;padding:56px 28px;max-width:720px;margin:0 auto">
      ${icon("search", "icon-xl")}<h1 style="margin-top:12px">${esc(title || "Page not found")}</h1>
      <p style="font-size:1.25rem">${esc(text || "We could not find this page.")}</p>
      <a class="btn btn-primary btn-lg" href="#/">${icon("home")}Go to my home page</a></div>`;
  };
})(window.Views);
