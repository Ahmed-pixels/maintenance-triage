/* =====================================================================
   config.js — Front-end configuration
   ---------------------------------------------------------------------
   API_MODE:
     "mock" → every call is answered by js/mock-server.js, which stores
              data in this browser's localStorage. NOTHING is sent to a
              real server, no MySQL database is used, and no emails are
              actually delivered. This is the mode used for the demo.
     "live" → calls go to the Node.js REST API described in the SDD
              (section 7.2) at API_BASE_URL, with the session token in
              the Authorization header.
   SYSTEM_CONFIG mirrors the `system_config` table (SDD 6.2, NFR-18):
   the priority rule and the assignment rule are data, not code.
   ===================================================================== */

/* When the page is served by the Node.js back end (server/), the server
   answers js/runtime-config.js with { API_MODE: "live" }. When the files are
   opened directly or hosted as static files, that file says "mock". */
const RUNTIME = window.RUNTIME_CONFIG || {};

window.APP_CONFIG = Object.freeze({
  API_MODE: RUNTIME.API_MODE || "mock",   // "mock" | "live"
  API_BASE_URL: RUNTIME.API_BASE_URL !== undefined ? RUNTIME.API_BASE_URL : "",  // "" = same server
  REQUEST_TIMEOUT_MS: 10000,              // SDD 7.4: wait up to 10 seconds
  MOCK_LATENCY_MS: 350,                   // small delay so the demo feels real
  STORAGE_KEY: "mtts_demo_db_v3",
  SESSION_KEY: "mtts_session_v1",
  PROPERTY_NAME: "Maple Court Residences"
});

window.SYSTEM_CONFIG = {
  /* Priority rule (FR-05, SDD 5.5):
     if safety risk = Yes → Emergency, otherwise → the urgency chosen. */
  priorityRule: {
    safetyRiskPriority: "Emergency",
    urgencyToPriority: { High: "High", Medium: "Medium", Low: "Low" }
  },
  /* Display order used for sorting (most urgent first). */
  priorityOrder: ["Emergency", "High", "Medium", "Low"],

  /* Assignment rule (FR-06, SDD 5.5). */
  assignmentRule: {
    activeStatuses: ["Assigned", "In Progress"], // what counts as workload
    tieBreaker: "leastRecentlyAssigned"
  },

  /* Allowed status changes (SDD 5.5, NFR-16). */
  statusFlow: ["Submitted", "Assigned", "In Progress", "Resolved"],
  allowedTransitions: {
    "Submitted": ["Assigned"],        // System, or Property Manager by assigning
    "Assigned": ["In Progress"],      // Assigned Technician
    "In Progress": ["Resolved"]       // Assigned Technician
  },
  /* Cancellation (addition): the Tenant may cancel before work starts. */
  cancellableStatuses: ["Submitted", "Assigned"],
  closedStatuses: ["Resolved", "Cancelled"],
  cancelReasons: ["It fixed itself", "I fixed it myself", "I sent it by mistake", "Another reason"],

  /* Access preferences (addition): when the technician may visit. */
  accessTimes: ["Any time", "Morning", "Afternoon", "Evening"],
  accessNoteMax: 300,

  /* Photo limits (FR-04, NFR-05, NFR-12). */
  photo: { allowedTypes: ["image/jpeg", "image/png"], maxBytes: 5 * 1024 * 1024 },

  /* Login lock (SDD 5.1 Authentication Module). */
  login: { maxFailedAttempts: 5, lockMinutes: 15 },

  /* Outcome a Technician records when a request is Resolved */
  outcomes: ["Repaired", "Replaced"],

  /* Tenant reviews of the Technician (after Resolved) */
  review: { min: 1, max: 5, commentMax: 500,
    labels: { 1: "Very poor", 2: "Poor", 3: "OK", 4: "Good", 5: "Excellent" } },

  /* Request text limits */
  description: { min: 10, max: 1000 },
  location: { min: 2, max: 255 }
};
