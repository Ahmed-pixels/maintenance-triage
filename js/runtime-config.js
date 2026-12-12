/* runtime-config.js — "mock" when the files are opened or hosted as plain
   static files. The Node.js server (server/) answers this same address with
   { API_MODE: "live" }, so the app then talks to the real REST API + MySQL. */
window.RUNTIME_CONFIG = { API_MODE: "mock" };
