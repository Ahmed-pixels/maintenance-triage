/* =====================================================================
   views-tenant.js — Tenant screens
   Home · Submit a request (FR-03/04/05/13) · My requests (FR-08) · Sent
   ===================================================================== */

window.Views = window.Views || {};

(function (V) {
  "use strict";
  const { esc, icon } = window.UI;
  const U = window.UI;
  const SYS = window.SYSTEM_CONFIG;
  const DRAFT_KEY = "mtts_request_draft";

  /* ------------------------------------------------------------------
     Tenant home
     ------------------------------------------------------------------ */
  V.tenantHome = async function (main) {
    const s = window.App.session;
    const [reqs, notes] = await Promise.all([window.Api.listRequests(), window.Api.notifications()]);
    const open = U.sortRequests(reqs.filter(U.isOpen));
    const fixed = reqs.filter(r => r.status === "Resolved").length;
    const unread = notes.filter(n => !n.read).length;
    const toRate = reqs.filter(r => r.status === "Resolved" && !r.review && r.technician)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    window.App.setPage(`
      <section class="greeting" aria-labelledby="hello">
        <div class="eyebrow">${esc(window.APP_CONFIG.PROPERTY_NAME)} · ${esc(s.user.unit || "")}</div>
        <h1 id="hello">${esc(U.greeting())}, <em>${esc(U.firstName(s.user.fullName))}</em>.</h1>
        <p class="lead">What would you like to do today?</p>
        <div class="hero-stats">
          <div class="hero-stat"><b>${open.length}</b><span>Open request${open.length === 1 ? "" : "s"}</span></div>
          <div class="hero-stat"><b>${fixed}</b><span>Fixed</span></div>
          <div class="hero-stat"><b>${unread}</b><span>New notification${unread === 1 ? "" : "s"}</span></div>
        </div>
      </section>

      <div class="section" style="margin-top:28px">
        <a class="btn-hero" href="#/tenant/new">
          <span class="hero-icon" aria-hidden="true">${icon("plus")}</span>
          <span><strong>Submit a Maintenance Request</strong><span class="sub">Tell us what needs fixing — it takes about one minute.</span></span>
          <span class="arrow" aria-hidden="true">${icon("arrow-right", "icon-lg")}</span>
        </a>
      </div>

      ${toRate.length ? `<div class="rate-prompt section" style="margin-top:24px">
        <span class="rp-icon" aria-hidden="true">${icon("star")}</span>
        <div><h2>How was your repair?</h2><p>${esc(toRate[0].categoryName)} · Request ${U.ref(toRate[0].id)} was fixed by ${esc(toRate[0].technician.fullName)}.${toRate.length > 1 ? ` (${toRate.length - 1} more to rate)` : ""}</p></div>
        <a class="btn btn-primary btn-lg" href="#/request/${toRate[0].id}">${icon("star")}Rate the technician</a>
      </div>` : ""}

      <section class="section" aria-labelledby="cur-title">
        <div class="section-head">
          <div><h2 id="cur-title">Your current requests</h2><p>Requests that are not finished yet. Emergencies are shown first.</p></div>
          <a class="btn" href="#/tenant/requests">${icon("list")}See all my requests</a>
        </div>
        ${open.length ? `<div class="request-list">${open.map(r => U.requestCard(r, "Tenant")).join("")}</div>`
          : U.empty("check-circle", "Nothing to fix right now", "You have no open requests. If something breaks, press “Submit a Maintenance Request”.")}
      </section>

      <div class="grid-2 section">
        <section class="card" aria-labelledby="nt-title">
          <div class="card-title"><h2 id="nt-title">Latest notifications</h2>${unread ? `<span class="new-dot">${unread} new</span>` : ""}</div>
          ${notes.length ? `<ul class="attention-list">${notes.slice(0, 3).map(n => `<li><a href="#/request/${n.requestId}">
              <span class="cat-tile" style="width:48px;height:48px;border-radius:14px" aria-hidden="true">${icon(n.eventType === "assignment" ? "user-check" : "bell")}</span>
              <span><span class="a-title">${esc(n.title)}</span><span class="a-sub" style="display:block">${esc(U.timeAgo(n.createdAt))} · Request ${U.ref(n.requestId)}</span></span>
              ${icon("chevron-right")}</a></li>`).join("")}</ul>` : `<p class="muted">No notifications yet.</p>`}
          <a class="btn btn-block" href="#/notifications" style="margin-top:18px">${icon("bell")}See all notifications</a>
        </section>
        <section class="card" aria-labelledby="help-title" style="background:linear-gradient(160deg,#fff 50%,var(--blue-100))">
          <h2 id="help-title">Need help?</h2>
          <div class="notice notice-danger" style="margin-bottom:18px">${icon("alert")}<div><h3>In an emergency</h3>
            <p>If there is a fire, a gas smell, or someone is hurt, <strong>call 911 first</strong>. Then send a request and answer “Yes” to the safety question.</p></div></div>
          <p style="margin:0">For other questions, call the property office on <strong>(013) 555-0100</strong>, Sunday to Thursday, 8 AM – 4 PM. <span class="muted">(sample number)</span></p>
        </section>
      </div>`);
  };

  /* ------------------------------------------------------------------
     Submit a maintenance request
     ------------------------------------------------------------------ */
  V.tenantNewRequest = async function (main) {
    const cats = await window.Api.categories();
    const draft = loadDraft();
    let photo = null;            // { file, name, type, size, dataUrl }
    let confirmDuplicate = false;

    const URG = [
      { v: "High", cls: "u-high", ic: "arrow-up", t: "High", d: "It stops me using part of my home." },
      { v: "Medium", cls: "u-medium", ic: "minus", t: "Medium", d: "It is a problem, but I can manage for a few days." },
      { v: "Low", cls: "u-low", ic: "arrow-down", t: "Low", d: "A small problem. It can wait." }
    ];
    const PLACES = ["Kitchen", "Bathroom", "Bedroom", "Living room", "Hallway", "Balcony", "Laundry area"];

    window.App.setPage(`
      <a class="back-link" href="#/tenant">${icon("arrow-left")}Back to home</a>
      <div class="section-head" style="margin-bottom:24px">
        <div><h1 style="margin:0">Submit a maintenance request</h1>
        <p>Please answer the questions below. Questions marked <span class="req-tag" style="margin:0">Required</span> must be answered.</p></div>
      </div>
      <div id="error-summary" tabindex="-1"></div>

      <form id="req-form" class="card form-card" novalidate>
        <!-- 1. Category -->
        <fieldset class="form-section" id="f-categoryId" aria-describedby="err-categoryId">
          <div class="q-head"><span class="q-num" aria-hidden="true">1</span>
            <legend><span class="q-title">What kind of problem is it?</span><span class="req-tag">Required</span>
            <span class="q-help">Choose the closest match. This helps us send the right technician.</span></legend></div>
          <div class="field-body">
            <div class="choice-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr))">
              ${cats.map(c => `<label class="choice"><input type="radio" name="categoryId" value="${c.id}" ${String(draft.categoryId) === String(c.id) ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon(c.icon)}</span><span>${esc(c.name)}<small>${esc(c.hint)}</small></span><span class="check">${icon("check")}</span></span></label>`).join("")}
            </div>
            <div id="other-note" aria-live="polite"></div>
            <div class="field-error" id="err-categoryId">${icon("alert")}<span></span></div>
          </div>
        </fieldset>

        <!-- 2. Location -->
        <div class="form-section" id="f-location">
          <div class="q-head"><span class="q-num" aria-hidden="true">2</span>
            <div><label class="q-label" for="location">Where is the problem?</label><span class="req-tag">Required</span>
            <span class="q-help" id="help-location">Type the room or place, or press one of the buttons below.</span></div></div>
          <div class="field-body">
            <input class="input" id="location" name="location" maxlength="255" value="${esc(draft.location || "")}" placeholder="For example: Kitchen, under the sink" aria-describedby="help-location err-location">
            ${window.Speech.micButton("location")}
            <div class="chips" role="group" aria-label="Quick choices for the place">${PLACES.map(p => `<button type="button" class="chip" data-place="${esc(p)}">${esc(p)}</button>`).join("")}</div>
            <div class="field-error" id="err-location">${icon("alert")}<span></span></div>
          </div>
        </div>

        <!-- 3. Description -->
        <div class="form-section" id="f-description">
          <div class="q-head"><span class="q-num" aria-hidden="true">3</span>
            <div><label class="q-label" for="description">Describe the problem</label><span class="req-tag">Required</span>
            <span class="q-help" id="help-description">Say what you see or hear, and when it started. Simple words are fine.</span></div></div>
          <div class="field-body">
            <textarea class="textarea" id="description" name="description" maxlength="${SYS.description.max}" placeholder="For example: Water is dripping from the pipe under the sink since yesterday." aria-describedby="help-description desc-count err-description">${esc(draft.description || "")}</textarea>
            <div class="under-field"><span class="char-count" id="desc-count" aria-live="polite"></span>${window.Speech.micButton("description")}</div>
            <div class="field-error" id="err-description">${icon("alert")}<span></span></div>
          </div>
        </div>

        <!-- 4. Urgency -->
        <fieldset class="form-section" id="f-urgency" aria-describedby="err-urgency">
          <div class="q-head"><span class="q-num" aria-hidden="true">4</span>
            <legend><span class="q-title">How urgent is it?</span><span class="req-tag">Required</span></legend></div>
          <div class="field-body">
            <div class="choice-grid cols-3">
              ${URG.map(u => `<label class="choice ${u.cls}"><input type="radio" name="urgency" value="${u.v}" ${draft.urgency === u.v ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon(u.ic)}</span><span>${u.t}<small>${u.d}</small></span><span class="check">${icon("check")}</span></span></label>`).join("")}
            </div>
            <div class="field-error" id="err-urgency">${icon("alert")}<span></span></div>
          </div>
        </fieldset>

        <!-- 5. Safety risk -->
        <fieldset class="form-section" id="f-safetyRisk" aria-describedby="err-safetyRisk">
          <div class="q-head"><span class="q-num" aria-hidden="true">5</span>
            <legend><span class="q-title">Could this problem hurt someone or damage the building?</span><span class="req-tag">Required</span>
            <span class="q-help">For example: sparks or a burning smell, water near electrics, a gas smell, or a front door that will not lock.</span></legend></div>
          <div class="field-body">
            <div class="choice-grid cols-2">
              <label class="choice s-yes"><input type="radio" name="safetyRisk" value="yes" ${draft.safetyRisk === "yes" ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon("alert")}</span><span>Yes, there is a safety risk<small>This makes the request an Emergency.</small></span><span class="check">${icon("check")}</span></span></label>
              <label class="choice s-no"><input type="radio" name="safetyRisk" value="no" ${draft.safetyRisk === "no" ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon("shield")}</span><span>No, nobody is at risk<small>Priority will follow the urgency you chose.</small></span><span class="check">${icon("check")}</span></span></label>
            </div>
            <div id="emergency-note" aria-live="polite"></div>
            <div class="field-error" id="err-safetyRisk">${icon("alert")}<span></span></div>
          </div>
        </fieldset>

        <!-- 6. Visit preferences (addition) -->
        <fieldset class="form-section" id="f-access">
          <div class="q-head"><span class="q-num" aria-hidden="true">6</span>
            <legend><span class="q-title">When can the technician visit?</span>
            <span class="q-help">We will pass this on to the technician. “Any time” is already chosen for you.</span></legend></div>
          <div class="field-body">
            <div class="choice-grid cols-4">
              ${SYS.accessTimes.map(t => `<label class="choice"><input type="radio" name="accessTime" value="${esc(t)}" ${(draft.accessTime || "Any time") === t ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon(U.ACCESS[t].icon)}</span><span>${esc(t)}<small>${esc(U.ACCESS[t].hint)}</small></span><span class="check">${icon("check")}</span></span></label>`).join("")}
            </div>
            <p class="sub-q" id="enter-q">If you are not at home, may the technician come in with the building key?</p>
            <div class="choice-grid cols-2" role="radiogroup" aria-labelledby="enter-q">
              <label class="choice"><input type="radio" name="entryPermission" value="yes" ${draft.entryPermission === "yes" ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon("door")}</span><span>Yes, they may come in<small>The property office will let them in.</small></span><span class="check">${icon("check")}</span></span></label>
              <label class="choice"><input type="radio" name="entryPermission" value="no" ${draft.entryPermission !== "yes" ? "checked" : ""}>
                <span class="tile"><span class="tile-icon">${icon("home")}</span><span>No, only when I am home<small>The technician will call you first.</small></span><span class="check">${icon("check")}</span></span></label>
            </div>
            <label class="sub-q" for="accessNote">Anything the technician should know? <span class="opt-tag">Optional</span></label>
            <input class="input" id="accessNote" name="accessNote" maxlength="${SYS.accessNoteMax}" value="${esc(draft.accessNote || "")}" placeholder="For example: Please ring the bell twice. I have a cat." aria-describedby="err-access">
            ${window.Speech.micButton("accessNote")}
            <div class="field-error" id="err-access">${icon("alert")}<span></span></div>
          </div>
        </fieldset>

        <!-- 7. Photo -->
        <div class="form-section" id="f-photo">
          <div class="q-head"><span class="q-num" aria-hidden="true">7</span>
            <div><span class="q-title" id="photo-title">Add a photo</span><span class="opt-tag">Optional</span>
            <span class="q-help">A photo helps the technician understand the problem. JPEG or PNG, up to 5 MB.</span></div></div>
          <div class="field-body">
            <input type="file" id="photo" accept="image/jpeg,image/png" class="sr-only" aria-labelledby="photo-title" aria-describedby="err-photo">
            <div id="photo-area"></div>
            <div class="field-error" id="err-photo">${icon("alert")}<span></span></div>
          </div>
        </div>

        <!-- Priority preview + submit -->
        <div class="form-section">
          <div class="priority-preview" aria-live="polite" id="prio-preview"></div>
          <div id="submit-area" style="margin-top:26px"></div>
        </div>
      </form>`);

    const form = main.querySelector("#req-form");
    const $ = (sel) => main.querySelector(sel);

    /* --- helpers that read the form --- */
    const val = () => {
      const g = (n) => (form.querySelector(`input[name=${n}]:checked`) || {}).value;
      const sr = g("safetyRisk");
      return {
        categoryId: g("categoryId") ? Number(g("categoryId")) : null,
        location: form.location.value, description: form.description.value,
        urgency: g("urgency") || null, safetyRisk: sr === "yes" ? true : sr === "no" ? false : null, safetyRaw: sr,
        accessTime: g("accessTime") || "Any time", entryPermission: g("entryPermission") === "yes", accessNote: form.accessNote.value
      };
    };

    function updateCount() {
      const n = form.description.value.trim().length;
      $("#desc-count").textContent = `${n} of ${SYS.description.max} letters` + (n > 0 && n < SYS.description.min ? ` — please write at least ${SYS.description.min}` : "");
    }

    /** Show the priority the system will give (same rule as the server). */
    function updatePriority() {
      const v = val();
      const cat = cats.find(c => c.id === v.categoryId);
      $("#other-note").innerHTML = cat && cat.managerAssigns ? `
        <div class="notice" style="margin-top:16px">${icon("help")}<div><h3>Not sure which type it is? That is fine.</h3>
          <p>Please describe the problem clearly in question 3. The property manager will read it and choose the right technician.</p></div></div>` : "";
      const p = v.safetyRisk === true ? SYS.priorityRule.safetyRiskPriority
        : v.safetyRisk === false && v.urgency ? SYS.priorityRule.urgencyToPriority[v.urgency] : null;
      $("#prio-preview").innerHTML = p
        ? `<div><p>Your request will be given this priority:</p><strong class="big">${esc(p)}</strong></div>${U.priorityBadge(p, true)}`
        : `<div><p>Priority</p><strong class="big" style="font-size:1.25rem">Answer questions 4 and 5 to see the priority.</strong></div>`;
      $("#emergency-note").innerHTML = v.safetyRisk === true ? `
        <div class="notice notice-danger" style="margin-top:18px">${icon("alert")}<div>
          <h3>This request will be marked as an EMERGENCY</h3>
          <p>Because you answered “Yes”, your request will get <strong>Emergency</strong> priority. It goes to the top of the list and is sent to a technician straight away.</p>
          <p><strong>If anyone is in immediate danger, call 911 now.</strong></p></div></div>` : "";
    }

    /** Photo area: upload button or preview. */
    function renderPhoto() {
      $("#photo-area").innerHTML = photo ? `
        <div class="photo-preview">
          <img src="${esc(photo.dataUrl)}" alt="Preview of the photo you chose">
          <div class="pv-info"><strong>${icon("check-circle")} Photo added</strong>
            <span class="muted" style="display:block;word-break:break-all">${esc(photo.name)} · ${esc(U.fileSize(photo.size))}</span>
            <div class="btn-row" style="margin-top:12px">
              <button type="button" class="btn" data-photo-change>${icon("camera")}Choose a different photo</button>
              <button type="button" class="btn btn-ghost" data-photo-remove>${icon("trash")}Remove photo</button>
            </div></div></div>`
        : `<label class="upload-zone" for="photo" tabindex="0" role="button" aria-describedby="photo-title">
            <span class="up-icon" aria-hidden="true">${icon("camera")}</span>
            <span><strong>Add a photo</strong><span>Press here to take a photo or choose one from your device. You can also drag a photo here.</span></span>
          </label>`;
      const zone = $(".upload-zone");
      if (zone) {
        zone.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); form.querySelector("#photo").click(); } });
        zone.addEventListener("dragover", e => { e.preventDefault(); zone.classList.add("dragging"); });
        zone.addEventListener("dragleave", () => zone.classList.remove("dragging"));
        zone.addEventListener("drop", e => { e.preventDefault(); zone.classList.remove("dragging"); if (e.dataTransfer.files[0]) takePhoto(e.dataTransfer.files[0]); });
      }
      const ch = $("[data-photo-change]"); if (ch) ch.addEventListener("click", () => form.querySelector("#photo").click());
      const rm = $("[data-photo-remove]"); if (rm) rm.addEventListener("click", () => { photo = null; form.querySelector("#photo").value = ""; renderPhoto(); });
    }

    /** Check a chosen file (type and size, FR-04) and show a preview. */
    async function takePhoto(file) {
      setFieldError("photo", null);
      if (!SYS.photo.allowedTypes.includes(file.type)) { setFieldError("photo", "This file cannot be used. Please choose a photo in JPEG or PNG format."); return; }
      if (file.size > SYS.photo.maxBytes) { setFieldError("photo", `This photo is too large (${U.fileSize(file.size)}). Photos must be 5 MB or smaller.`); return; }
      try {
        const dataUrl = await U.compressImage(file, 1280);   // demo storage only
        photo = { file, name: file.name, type: file.type, size: file.size, dataUrl };
        renderPhoto();
      } catch (e) { setFieldError("photo", "We could not open this photo. Please try a different one."); }
    }

    function setFieldError(field, msg) {
      const wrap = $("#f-" + field);
      if (!wrap) return;
      wrap.classList.toggle("has-error", !!msg);
      const box = $("#err-" + field);
      if (box) box.querySelector("span").textContent = msg || "";
      const input = { categoryId: 1, urgency: 1, safetyRisk: 1 }[field] ? null : form.querySelector("#" + (field === "access" ? "accessNote" : field));
      if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
    }

    /** Client-side check before sending (the server checks again). */
    function validate(v) {
      const e = {};
      if (!v.categoryId) e.categoryId = "Please choose what kind of problem it is.";
      if (v.location.trim().length < SYS.location.min) e.location = "Please tell us where the problem is — for example “Kitchen”.";
      if (v.description.trim().length < SYS.description.min) e.description = `Please describe the problem in a few words (at least ${SYS.description.min} letters).`;
      if (!v.urgency) e.urgency = "Please choose how urgent the problem is: High, Medium or Low.";
      if (v.safetyRisk === null) e.safetyRisk = "Please answer Yes or No: could this problem hurt someone?";
      return e;
    }

    const LABELS = { categoryId: "Question 1 — kind of problem", location: "Question 2 — where", description: "Question 3 — description",
      urgency: "Question 4 — urgency", safetyRisk: "Question 5 — safety", access: "Question 6 — visit", photo: "Question 7 — photo" };

    /** Error summary at the top, with links to each field. */
    function showErrors(errors) {
      Object.keys(LABELS).forEach(k => setFieldError(k, errors[k] || null));
      const keys = Object.keys(errors);
      const box = $("#error-summary");
      if (!keys.length) { box.innerHTML = ""; return; }
      box.innerHTML = `<div class="notice notice-danger" role="alert" style="margin-bottom:24px">${icon("alert")}<div>
        <h3>Please check ${keys.length === 1 ? "1 answer" : keys.length + " answers"} before sending</h3>
        <ul>${keys.map(k => `<li><a href="#f-${k}" data-jump="${k}">${esc(LABELS[k])}:</a> ${esc(errors[k])}</li>`).join("")}</ul></div></div>`;
      box.querySelectorAll("[data-jump]").forEach(a => a.addEventListener("click", ev => {
        ev.preventDefault();
        const sec = $("#f-" + a.dataset.jump);
        sec.scrollIntoView({ block: "center" });
        const target = sec.querySelector("input:checked, input:not([type=file]), textarea") || sec.querySelector("input");
        if (target) target.focus({ preventScroll: true });
      }));
      box.scrollIntoView({ block: "start" });
      box.focus({ preventScroll: true });
    }

    function renderSubmit(dupe) {
      if (dupe) {
        $("#submit-area").innerHTML = `
          <div class="notice notice-warning" role="alert" tabindex="-1" id="dup-box">${icon("info")}<div>
            <h3>You already reported a similar problem</h3>
            <p>This open request is for the same kind of problem in the same place. You may not need to send a new one.</p></div></div>
          <div style="margin:18px 0">${U.requestCard(dupe, "Tenant")}</div>
          <div class="btn-row">
            <a class="btn btn-primary btn-lg" href="#/request/${dupe.id}">${icon("check")}Keep my existing request</a>
            <button type="button" class="btn btn-lg" data-send-anyway>${icon("send")}Send this new request anyway</button>
          </div>`;
        $("#dup-box").focus();
        $("[data-send-anyway]").addEventListener("click", () => { confirmDuplicate = true; form.requestSubmit(); });
        return;
      }
      $("#submit-area").innerHTML = `
        <div class="btn-row">
          <button type="submit" class="btn btn-success btn-lg" style="flex:1 1 280px">${icon("send")}<span>Send my request</span></button>
          <a class="btn btn-lg" href="#/tenant">${icon("x")}Cancel</a>
        </div>
        <p class="muted" style="margin:14px 0 0;font-size:1.05rem">After sending, we will choose a technician and tell you who it is.</p>`;
    }

    /* --- events --- */
    main.querySelectorAll("[data-place]").forEach(b => b.addEventListener("click", () => {
      form.location.value = b.dataset.place; setFieldError("location", null); saveDraft(val()); form.location.focus();
    }));
    form.addEventListener("input", () => { updateCount(); saveDraft(val()); if (confirmDuplicate === false && $("[data-send-anyway]")) renderSubmit(null); });
    form.addEventListener("change", (e) => {
      updatePriority(); saveDraft(val());
      if (e.target.name && e.target.type === "radio") setFieldError(e.target.name, null);
    });
    form.querySelector("#photo").addEventListener("change", e => { if (e.target.files[0]) takePhoto(e.target.files[0]); });

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = val();
      const errors = validate(v);
      if (Object.keys(errors).length) { confirmDuplicate = false; showErrors(errors); return; }
      showErrors({});
      const btn = form.querySelector("[type=submit]");
      U.busy(btn, true, "Sending…");
      try {
        const res = await window.Api.submitRequest({
          categoryId: v.categoryId, location: v.location, description: v.description, urgency: v.urgency,
          safetyRisk: v.safetyRisk, confirmDuplicate,
          accessTime: v.accessTime, entryPermission: v.entryPermission, accessNote: v.accessNote,
          photo: photo ? { name: photo.name, type: photo.type, size: photo.size, dataUrl: photo.dataUrl } : null,
          photoFile: photo ? photo.file : null
        });
        sessionStorage.removeItem(DRAFT_KEY);
        location.hash = "#/tenant/submitted/" + res.requestId;
      } catch (e) {
        confirmDuplicate = false;
        if (e.status === 409 && e.existing) { renderSubmit(e.existing); return; }
        if (e.fields) { showErrors(e.fields); }
        else {
          $("#error-summary").innerHTML = `<div class="notice notice-danger" role="alert" style="margin-bottom:24px">${icon("alert")}<div><h3>Your request was not sent</h3><p>${esc(e.message)}</p></div></div>`;
          $("#error-summary").focus();
        }
        renderSubmit(null);
      }
    });

    window.Speech.bindMics(main, () => { updateCount(); saveDraft(val()); });
    renderPhoto(); renderSubmit(null); updateCount(); updatePriority();
  };

  /** Keep typed answers if the page is left by mistake (NFR-15). Photo is not kept. */
  function saveDraft(v) {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ categoryId: v.categoryId, location: v.location, description: v.description, urgency: v.urgency, safetyRisk: v.safetyRaw,
      accessTime: v.accessTime, entryPermission: v.entryPermission ? "yes" : "no", accessNote: v.accessNote })); } catch (e) { /* ignore */ }
  }
  function loadDraft() { try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY)) || {}; } catch (e) { return {}; } }

  /* ------------------------------------------------------------------
     Confirmation after sending
     ------------------------------------------------------------------ */
  V.tenantSubmitted = async function (main, params) {
    const r = await window.Api.getRequest(params[0]);
    const assigned = !!r.technician;
    window.App.setPage(`
      <div class="card success-hero" role="status">
        <div class="big-check" aria-hidden="true">${icon("check")}</div>
        <h1>Your request has been sent</h1>
        <p style="font-size:1.25rem;margin-bottom:6px">Your request number is</p>
        <div class="ref-big">${U.ref(r.id)}</div>
        <div class="request-badges" style="justify-content:center;margin-top:14px">${U.priorityBadge(r.priorityLevel, true)}${U.statusBadge(r.status, true)}</div>
      </div>

      <div class="grid-2 section" style="margin-top:24px">
        <section class="card">
          <h2>Who will help</h2>
          ${assigned ? `<div class="notice notice-success">${icon("user-check")}<div><h3>${esc(r.technician.fullName)}</h3>
              <p>Our ${esc(r.categoryName)} technician has been chosen for this job. You will get a notification when work starts.</p></div></div>`
            : r.managerAssigns ? `<div class="notice">${icon("help")}<div><h3>The property manager will choose</h3>
              <p>You chose <strong>Other</strong>, so the property manager will read your description and choose the right technician. You will get a notification when someone is assigned.</p></div></div>`
            : `<div class="notice notice-warning">${icon("info")}<div><h3>We are finding a technician</h3>
              <p>No technician for <strong>${esc(r.categoryName)}</strong> is available in the system right now. Your request is saved and the property manager can see it.</p></div></div>`}
          ${r.priorityLevel === "Emergency" ? `<div class="notice notice-danger" style="margin-top:16px">${icon("alert")}<div><h3>Emergency priority</h3><p>Your request is at the top of the list. If anyone is in immediate danger, call <strong>911</strong>.</p></div></div>` : ""}
        </section>
        <section class="card">
          <h2>What happens next</h2>
          <ol class="next-steps">
            <li><span class="n">1</span><span>${assigned ? "The technician sees your request on their job list." : "The property manager arranges a technician."}</span></li>
            <li><span class="n">2</span><span>When work starts, the status changes to <strong>In Progress</strong>.</span></li>
            <li><span class="n">3</span><span>When the problem is fixed, the status changes to <strong>Resolved</strong>.</span></li>
          </ol>
          <p class="muted" style="margin:18px 0 0">You will get a notification at each step — here and by email.</p>
          <p class="muted" style="margin:10px 0 0">${icon(U.ACCESS[r.accessTime].icon)} Visit time you chose: <strong>${esc(U.accessText(r))}</strong>. You can cancel the request until work starts.</p>
        </section>
      </div>
      <div class="btn-row section" style="justify-content:center">
        <a class="btn btn-primary btn-lg" href="#/request/${r.id}">${icon("eye")}View this request</a>
        <a class="btn btn-lg" href="#/tenant">${icon("home")}Back to home</a>
      </div>`);
  };

  /* ------------------------------------------------------------------
     My requests — list with tabs and search (FR-08)
     ------------------------------------------------------------------ */
  V.tenantRequests = async function (main) {
    const all = U.sortRequests(await window.Api.listRequests());
    let tab = "all", q = "";
    const counts = { all: all.length, open: all.filter(U.isOpen).length, done: all.filter(r => r.status === "Resolved").length, cancelled: all.filter(r => r.status === "Cancelled").length };
    const TABS = [["all", "All"], ["open", "Not finished"], ["done", "Fixed"]].concat(counts.cancelled ? [["cancelled", "Cancelled"]] : []);

    window.App.setPage(`
      <div class="section-head">
        <div><h1 style="margin:0">My requests</h1><p>Everything you have reported, with its current status.</p></div>
        <a class="btn btn-success btn-lg" href="#/tenant/new">${icon("plus")}New request</a>
      </div>
      <div class="tabs" role="tablist" aria-label="Show requests">
        ${TABS.map(([k, l]) =>
          `<button class="tab" role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}<span class="count">${counts[k]}</span></button>`).join("")}
      </div>
      <div class="toolbar"><div class="field search">
        <label class="label" for="q">Search my requests</label>
        <div class="search-wrap">${icon("search")}<input class="input" id="q" type="search" placeholder="For example: sink, kitchen or 1001"></div>
      </div></div>
      <p class="muted" id="result-count" role="status"></p>
      <div id="list" class="request-list"></div>`);

    function draw() {
      const term = q.trim().toLowerCase().replace(/^#/, "");
      const inTab = { all: () => true, open: U.isOpen, done: r => r.status === "Resolved", cancelled: r => r.status === "Cancelled" }[tab];
      const rows = all.filter(r => inTab(r) &&
        (!term || [r.id, r.categoryName, r.location, r.description, r.status].join(" ").toLowerCase().includes(term)));
      main.querySelector("#result-count").textContent = `Showing ${rows.length} request${rows.length === 1 ? "" : "s"}.`;
      main.querySelector("#list").innerHTML = rows.length ? rows.map(r => U.requestCard(r, "Tenant", { showDescription: true })).join("")
        : U.empty("search", "No requests found", term ? "Try a different word, or clear the search box." : "There are no requests in this list.");
    }
    main.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => {
      tab = b.dataset.tab;
      main.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
      draw();
    }));
    main.querySelector("#q").addEventListener("input", e => { q = e.target.value; draw(); });
    draw();
  };
})(window.Views);
