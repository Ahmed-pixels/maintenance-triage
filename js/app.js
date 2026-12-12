/* =====================================================================
   app.js — Application shell: session, routing, header, messages
   ---------------------------------------------------------------------
   Routes use the address hash (#/tenant, #/request/1001 …) so the app works
   by simply opening index.html — no build step or server needed.
   ===================================================================== */

window.App = (function () {
  "use strict";
  const CFG = window.APP_CONFIG;
  const { esc, icon } = window.UI;

  let session = null;          // { token, role, user }
  let pendingFlash = null;     // confirmation message shown on the next screen
  let firstRender = true;

  /* ---------- Session (sessionStorage: ends when the browser tab closes) ---------- */
  function loadSession() {
    try { session = JSON.parse(sessionStorage.getItem(CFG.SESSION_KEY)); } catch (e) { session = null; }
  }
  function saveSession(s) { session = s; sessionStorage.setItem(CFG.SESSION_KEY, JSON.stringify(s)); }
  function clearSession() { session = null; sessionStorage.removeItem(CFG.SESSION_KEY); }

  /** Home page for each role. */
  function homeFor(role) {
    return { "Tenant": "#/tenant", "Technician": "#/tech", "Property Manager": "#/manager" }[role] || "#/login";
  }

  /* ---------- Navigation items per role (kept short: 2–4 items) ---------- */
  const NAV = {
    "Tenant": [
      { href: "#/tenant", label: "Home", icon: "home" },
      { href: "#/tenant/new", label: "New Request", icon: "plus" },
      { href: "#/tenant/requests", label: "My Requests", icon: "list" },
      { href: "#/notifications", label: "Notifications", icon: "bell", badge: true }
    ],
    "Technician": [
      { href: "#/tech", label: "My Jobs", icon: "wrench" },
      { href: "#/notifications", label: "Notifications", icon: "bell", badge: true }
    ],
    "Property Manager": [
      { href: "#/manager", label: "Overview", icon: "chart" },
      { href: "#/manager/requests", label: "All Requests", icon: "list" },
      { href: "#/manager/technicians", label: "Technicians", icon: "users" }
    ]
  };

  /* ---------- Routes ---------- */
  const T = ["Tenant"], TECH = ["Technician"], PM = ["Property Manager"];
  const routes = [
    { re: /^\/login$/, view: "login", public: true },
    { re: /^\/tenant$/, view: "tenantHome", roles: T, nav: "#/tenant" },
    { re: /^\/tenant\/new$/, view: "tenantNewRequest", roles: T, nav: "#/tenant/new" },
    { re: /^\/tenant\/requests$/, view: "tenantRequests", roles: T, nav: "#/tenant/requests" },
    { re: /^\/tenant\/submitted\/(\d+)$/, view: "tenantSubmitted", roles: T, nav: "#/tenant/requests" },
    { re: /^\/tech$/, view: "techHome", roles: TECH, nav: "#/tech" },
    { re: /^\/manager$/, view: "managerHome", roles: PM, nav: "#/manager" },
    { re: /^\/manager\/requests$/, view: "managerRequests", roles: PM, nav: "#/manager/requests" },
    { re: /^\/manager\/technicians$/, view: "managerTechnicians", roles: PM, nav: "#/manager/technicians" },
    { re: /^\/request\/(\d+)$/, view: "requestDetails", roles: [...T, ...TECH, ...PM] },
    { re: /^\/notifications$/, view: "notifications", roles: [...T, ...TECH], nav: "#/notifications" }
  ];

  /** Parse "#/manager/requests?status=Assigned" → { path, query }. */
  function parseHash() {
    const h = (location.hash || "").replace(/^#/, "") || "/";
    const [path, qs] = h.split("?");
    return { path, query: new URLSearchParams(qs || "") };
  }

  /* ---------- Rendering ---------- */
  async function render() {
    const { path, query } = parseHash();
    const main = document.getElementById("main");

    if (path === "/" || path === "") { location.replace(session ? homeFor(session.role) : "#/login"); return; }

    const route = routes.find(r => r.re.test(path));
    if (!route) { renderShell(null); setPage(window.Views.notFound()); return; }
    const params = path.match(route.re).slice(1);

    if (route.public) {
      if (session) { location.replace(homeFor(session.role)); return; }
      document.body.classList.add("is-login");
      renderShell(null);
      await window.Views[route.view](main, params, query);
      afterRender();
      return;
    }
    if (!session) { pendingFlash = { type: "error", text: "Please log in to continue." }; location.replace("#/login"); return; }

    document.body.classList.remove("is-login");
    renderShell(route.nav || null);

    // Access control on the client mirrors the server check (FR-12)
    if (!route.roles.includes(session.role)) { setPage(window.Views.accessDenied(session.role)); afterRender(); return; }

    main.innerHTML = `<div class="container page"><p class="muted" role="status">${icon("clock")} Loading…</p></div>`;
    try {
      await window.Views[route.view](main, params, query);
    } catch (err) { handleError(err); }
    afterRender();
    refreshBadge();
  }

  /** Put page HTML inside the standard container (with any pending message). */
  function setPage(html) {
    const main = document.getElementById("main");
    main.innerHTML = `<div class="container page">${flashHtml()}${html}</div>`;
    bindFlashClose(main);
  }

  /** After each screen: move focus to the main heading and scroll up. */
  function afterRender() {
    if (!firstRender) {
      window.scrollTo(0, 0);
      const h1 = document.querySelector("#main h1");
      if (h1) { h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
    }
    firstRender = false;
  }

  /** Header + bottom navigation for the logged-in role. */
  function renderShell(activeNav) {
    const header = document.getElementById("site-header");
    const footer = document.getElementById("site-footer");
    if (!session || document.body.classList.contains("is-login")) {
      header.hidden = true; header.innerHTML = ""; document.body.classList.remove("has-bottom-nav");
      footer.hidden = false;
      return;
    }
    header.hidden = false; footer.hidden = false;
    const u = session.user;
    const items = NAV[session.role];
    const roleCls = { "Tenant": "role-tenant", "Technician": "role-technician", "Property Manager": "role-manager" }[session.role];
    const subtitle = session.role === "Tenant" ? (u.unit || "Tenant")
      : session.role === "Technician" ? `Technician · ${u.categoryName}` : "Property Manager";
    document.body.classList.add("has-bottom-nav");
    header.innerHTML = `
      <div class="container header-inner">
        <a class="brand" href="${homeFor(session.role)}" aria-label="Maintenance Triage — go to my home page">
          <svg class="brand-mark" aria-hidden="true"><use href="#i-brand"></use></svg>
          <span class="brand-text"><strong>Maintenance Triage</strong><span>${esc(CFG.PROPERTY_NAME)}</span></span>
        </a>
        <nav class="main-nav" aria-label="Main menu">
          <ul>${items.map(it => `<li><a href="${it.href}" ${it.href === activeNav ? 'aria-current="page"' : ""}>
            ${icon(it.icon)}<span>${esc(it.label)}</span>${it.badge ? '<span class="nav-badge" data-unread hidden></span>' : ""}</a></li>`).join("")}</ul>
        </nav>
        <div class="tool-row header-tool-row">${window.Speech.readButton()}${window.I18N.toggleButton()}</div>
        <span class="hdr-break" aria-hidden="true"></span>
        <div class="header-tools">
          ${textSizeControl()}
          <div class="user-chip"><span class="avatar ${roleCls}" aria-hidden="true">${esc(window.UI.initials(u.fullName))}</span>
            <span class="who"><strong>${esc(u.fullName)}</strong><span>${esc(subtitle)}</span></span></div>
          <button class="btn btn-logout" type="button" data-logout>${icon("logout")}<span>Log out</span></button>
        </div>
      </div>`;
    header.querySelector("[data-logout]").addEventListener("click", logout);
    bindTextSize(header);
  }

  /* ---------- Text size (A / A+ / A++) — remembered on this device ---------- */
  function textSizeControl() {
    const cur = localStorage.getItem("mtts_text_size") || "normal";
    const b = (v, l, n) => `<button type="button" data-size="${v}" aria-pressed="${cur === v}" aria-label="${n}">${l}</button>`;
    return `<div class="text-size" role="group" aria-label="Text size"><span class="label">Text size</span>
      ${b("normal", "A", "Normal text")}${b("large", "A+", "Large text")}${b("xlarge", "A++", "Extra large text")}</div>`;
  }
  function bindTextSize(root) {
    root.querySelectorAll("[data-size]").forEach(btn => btn.addEventListener("click", () => {
      const v = btn.dataset.size;
      localStorage.setItem("mtts_text_size", v);
      applyTextSize();
      root.querySelectorAll("[data-size]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.size === v)));
    }));
  }
  function applyTextSize() {
    const v = localStorage.getItem("mtts_text_size") || "normal";
    if (v === "normal") document.documentElement.removeAttribute("data-text-size");
    else document.documentElement.setAttribute("data-text-size", v);
  }

  /** Update the red unread number on "Notifications". */
  async function refreshBadge() {
    const badge = document.querySelector("[data-unread]");
    if (!badge || !session) return;
    try {
      const list = await window.Api.notifications();
      const n = list.filter(x => !x.read).length;
      badge.hidden = n === 0;
      badge.textContent = n;
      badge.setAttribute("aria-label", `${n} unread`);
    } catch (e) { /* ignore */ }
  }

  /* ---------- Confirmation messages ("flash") ---------- */
  function flash(text, type) { pendingFlash = { text, type: type || "success" }; }
  function flashHtml() {
    if (!pendingFlash) return "";
    const f = pendingFlash; pendingFlash = null;
    return `<div class="flash ${f.type === "error" ? "error" : ""}" role="${f.type === "error" ? "alert" : "status"}" tabindex="-1">
      ${icon(f.type === "error" ? "alert" : "check-circle")}<span>${esc(f.text)}</span>
      <button type="button" class="btn btn-ghost flash-close" aria-label="Close this message">${icon("x")}</button></div>`;
  }
  function bindFlashClose(root) {
    root.querySelectorAll(".flash-close").forEach(b => b.addEventListener("click", () => b.closest(".flash").remove()));
  }

  /* ---------- Login / logout ---------- */
  function onLogin(data) {
    saveSession({ token: data.token, role: data.role, user: data.user });
    flash(`Welcome, ${data.user.fullName}. You are now logged in.`);
    location.hash = homeFor(data.role);
  }
  function logout() {
    clearSession();
    flash("You have logged out safely. See you next time.");
    location.hash = "#/login";
  }

  /** Turn API errors into friendly screens or messages. */
  function handleError(err) {
    if (err && err.status === 401) { clearSession(); flash(err.message, "error"); location.hash = "#/login"; return; }
    if (err && err.status === 403) { setPage(window.Views.accessDenied(session && session.role)); return; }
    if (err && err.status === 404) { setPage(window.Views.notFound("Request not found", "We could not find that request. It may have been typed incorrectly.")); return; }
    setPage(`<div class="notice notice-danger" role="alert">${icon("alert")}<div><h3>Something went wrong</h3><p>${esc((err && err.message) || "Please try again.")}</p></div></div>`);
    console.error(err);
  }

  /* ---------- Start ---------- */
  function start() {
    window.I18N.start();
    window.Speech.init();
    applyTextSize();
    loadSession();
    if (CFG.API_MODE === "live") {
      // Real back end: no "demo" strip and no reset button.
      document.getElementById("demo-strip").hidden = true;
      document.getElementById("reset-demo").hidden = true;
    }
    window.addEventListener("hashchange", render);
    document.getElementById("reset-demo").addEventListener("click", async () => {
      const ok = await window.UI.confirmDialog({ title: "Reset the demo data?", icon: "refresh",
        message: "All requests, changes and notifications made in this browser will be replaced with the original sample data. You will be logged out.",
        okText: "Yes, reset", okIcon: "refresh" });
      if (!ok) return;
      await window.Api.resetDemo();
      clearSession(); flash("The demo data has been reset.");
      location.hash = "#/login"; render();
    });
    render();
  }

  return {
    start, render, setPage, flash, flashHtml, bindFlashClose, onLogin, logout, handleError, homeFor, refreshBadge,
    get session() { return session; },
    takeFlash() { const f = pendingFlash; pendingFlash = null; return f; }
  };
})();
