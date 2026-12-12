/* =====================================================================
   api.js — The only place the screens talk to the "server".
   ---------------------------------------------------------------------
   Every function maps to a REST endpoint from the SDD (section 7.2).
   In "mock" mode the call is answered by MockServer in this browser.
   In "live" mode the same call is sent with fetch() to the Node.js API,
   so switching to the real back end only needs APP_CONFIG.API_MODE = "live".
   All functions return a Promise that resolves with data, or rejects with
   an ApiError { status, message, fields?, existing?, attemptsLeft? }.
   ===================================================================== */

window.Api = (function () {
  "use strict";
  const CFG = window.APP_CONFIG;

  class ApiError extends Error {
    constructor(status, payload) {
      super((payload && payload.error && payload.error.message) || "Something went wrong. Please try again.");
      this.status = status;
      Object.assign(this, payload || {});
    }
  }

  /** Current session token (kept in sessionStorage → ends when the tab closes). */
  function token() {
    try { return (JSON.parse(sessionStorage.getItem(CFG.SESSION_KEY)) || {}).token || null; }
    catch (e) { return null; }
  }

  /** Send one request to the mock or the live server. */
  async function request(method, path, body) {
    if (CFG.API_MODE === "mock") {
      await new Promise(r => setTimeout(r, CFG.MOCK_LATENCY_MS));
      // Copy the body so the mock cannot change the caller's objects.
      const res = window.MockServer.handle(method, path, body ? JSON.parse(JSON.stringify(body)) : {}, token());
      if (res.status >= 200 && res.status < 300) return res.data;
      throw new ApiError(res.status, res);
    }

    // ---- live mode: real Node.js REST API ----
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CFG.REQUEST_TIMEOUT_MS);
    const headers = {};
    const t = token(); if (t) headers.Authorization = "Bearer " + t;
    let payload;
    if (body instanceof FormData) payload = body;                       // photo upload (multipart)
    else if (body) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    try {
      const res = await fetch(CFG.API_BASE_URL + path, { method, headers, body: payload, signal: ctrl.signal });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(res.status, json);
      return json;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(0, { error: { message: "We could not reach the server. Please check your internet connection and try again." } });
    } finally { clearTimeout(timer); }
  }

  /** Build the body for POST /api/requests. Live mode uses multipart form data. */
  function requestBody(form) {
    if (CFG.API_MODE === "live") {
      const fd = new FormData();
      ["categoryId", "description", "location", "urgency", "accessTime", "accessNote"].forEach(k => fd.append(k, form[k] === undefined || form[k] === null ? "" : form[k]));
      fd.append("safetyRisk", String(form.safetyRisk));
      fd.append("entryPermission", String(!!form.entryPermission));
      if (form.confirmDuplicate) fd.append("confirmDuplicate", "true");
      if (form.photoFile) fd.append("photo", form.photoFile);
      return fd;
    }
    const b = Object.assign({}, form);
    delete b.photoFile;
    return b;
  }

  return {
    ApiError,
    login: (username, password) => request("POST", "/api/login", { username, password }),
    me: () => request("GET", "/api/me"),
    categories: () => request("GET", "/api/categories"),
    listRequests: () => request("GET", "/api/requests"),
    getRequest: (id) => request("GET", `/api/requests/${encodeURIComponent(id)}`),
    submitRequest: (form) => request("POST", "/api/requests", requestBody(form)),
    updateStatus: (id, status, outcome) => request("PATCH", `/api/requests/${encodeURIComponent(id)}/status`, { status, outcome }),
    cancelRequest: (id, reason, note) => request("PATCH", `/api/requests/${encodeURIComponent(id)}/cancel`, { reason, note }),
    reportReplacement: (id, item, note) => request("PATCH", `/api/requests/${encodeURIComponent(id)}/replacement`, { item, note }),
    submitReview: (id, rating, comment) => request("POST", `/api/requests/${encodeURIComponent(id)}/review`, { rating, comment }),
    reviews: () => request("GET", "/api/reviews"),
    reassign: (id, technicianId) => request("PATCH", `/api/requests/${encodeURIComponent(id)}/assignment`, { technicianId }),
    dashboard: () => request("GET", "/api/dashboard"),
    technicians: () => request("GET", "/api/technicians"),
    notifications: () => request("GET", "/api/notifications"),
    markAllRead: () => request("POST", "/api/notifications/read-all"),
    markRead: (id) => request("PATCH", `/api/notifications/${encodeURIComponent(id)}/read`),
    resetDemo: () => request("POST", "/api/demo/reset")    // demo only
  };
})();
