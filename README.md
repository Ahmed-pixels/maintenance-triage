# Landlord–Tenant Maintenance Triage System

A working front-end prototype for the CSC 305 project. It is built with plain **HTML5, CSS3 and JavaScript**, with no frameworks and no build step. It is designed first for **older adults**: large text, large buttons, plain words, strong contrast, and one clear action per screen.

The project has **two ways to run**. Both use exactly the same screens:

| | **Demo mode** (browser only) | **Live mode** (real back end) |
|---|---|---|
| How | Open `index.html` or the standalone file | `server/`: Node.js + Express + MySQL 8 |
| Data | This browser's `localStorage` | MySQL database (tables from SDD 6.2) |
| Passwords | Plain demo passwords in the browser | bcrypt hashes |
| Emails | **Not sent.** Shown in the app as "Sent (simulated)" | Sent with Nodemailer over SMTP, up to 4 attempts. If no SMTP server is set up, they are marked "Logged" and not sent. |
| Photos | Shrunk and kept in the browser | Saved as files; only the path is stored in MySQL |

> **Demo mode is a simulation.** It connects to no database and sends no emails. A strip at the top of every page says so. That strip disappears in live mode.

---

## How to run it

**Option A: single file (easiest for the presentation)**
Open `Maintenance-Triage-standalone.html` in Chrome, Edge, Firefox or Safari. Everything is in that one file.

**Option B: the organized project**
Open `index.html` in a browser by double-clicking it. Or serve the folder:

```bash
python3 -m http.server 8000
```

Then go to http://localhost:8000.

**Option C: the real back end (live mode)**
See [server/README.md](server/README.md). In short: install Node.js 18+ and MySQL 8, then run `npm install`, `npm run setup` and `npm start` in `server/`, and open http://localhost:3000.

Fonts (Atkinson Hyperlegible and Fraunces) load from Google Fonts. Without internet, the app falls back to system fonts and still works.

### Demo accounts (password for all: `demo1234`)

| Role | Username | Notes |
|---|---|---|
| Tenant | `margaret` | Apartment 4B, has open and fixed requests |
| Technician | `james` | Plumbing. Has an **Emergency** job |
| Property Manager | `sarah` | Full dashboard |
| Other tenants | `harold`, `fatima`, `robert` | |
| Other technicians | `khalid` (Plumbing), `maria` and `yusuf` (Electrical), `daniel` (Heating & Cooling), `noura` (Appliances), `tom` (Doors, Windows & Locks), `ali` (General Repairs) | |

On the login page you can press a name to log in at once. **Reset demo data** (footer) restores the original sample data.

### Suggested demo script (about 5 minutes)
1. Log in as **margaret** and press **Submit a Maintenance Request**. Choose Plumbing, "Bathroom", type a description, choose **High**, and answer **Yes** to the safety question. The red Emergency notice appears, and the priority preview changes to **Emergency**.
2. Add a photo to see the preview. Send the request. The confirmation shows the request number and the technician chosen automatically: the plumber with the fewest active jobs.
3. Send a second Plumbing request for "Kitchen". The **duplicate check** appears because #1001 is already open there.
4. Log out and log in as **james** or **khalid**. Press **Start work**, then **Mark as fixed**. Each change asks for confirmation and then shows a confirmation message.
5. Log back in as **margaret**. Open **Notifications** and the request **history** (the timeline and the 4-step tracker).
6. Log in as **sarah**. Show the overview cards, the charts, and **Needs attention**. Open #1010 (Pest Control): no technician handles that category, so it stays *Submitted* (the documented alternate flow). Open another request and change its technician.
7. While logged in as a Tenant, try `#/manager` in the address bar. The **Access denied** page appears.
8. **New features:** as **margaret**, the home page asks "How was your repair?" for #1013. Rate it from 1 to 5 stars. As **noura**, open #1007: the oven element needs **replacement**. Press **Mark as fixed** and choose "Replaced with a new one". As **james**, open an In Progress job and use **It can't be repaired — needs replacement**. As **fatima**, send a request with the type **Other**. As **sarah**, open #1015 (Other): you choose from **all** technicians. Look at the stars on the **Technicians** page.

---

## How the requirements map to the code

| Requirement | Where |
|---|---|
| FR-01 Log in; lock for 15 min after 5 failed tries | `mock-server.js` → `Authentication`, `views-common.js` → `login` |
| FR-02 / FR-12 Role-based access, "Access denied" | `mock-server.js` → `AccessControl`; route guard in `app.js` |
| FR-03 Submit request (category, description, location, urgency, safety risk, optional photo) | `views-tenant.js` → `tenantNewRequest` |
| FR-04 Field validation; JPEG/PNG ≤ 5 MB | `views-tenant.js` (instant) and `RequestManagement.validate` (server) |
| FR-05 Priority: Emergency if safety risk, otherwise the urgency | `PriorityScoring` with the rule read from `SYSTEM_CONFIG` (NFR-18) |
| FR-06 Assignment: matching category → fewest active → assigned least recently | `TechnicianAssignment.chooseTechnician` |
| FR-07 Assigned → In Progress → Resolved, only by the assigned Technician | `StatusTracking.apply`; `views-technician.js` |
| FR-08 Tenant sees status and history | `views-common.js` → `requestDetails` (stepper and timeline) |
| FR-09 Notify Tenant and Technician on assignment and status change | `Notification.send` (simulated email) and the Notifications page |
| FR-10 Dashboard: counts by status, active per Technician, average response time | `Dashboard.summary`; `views-manager.js` |
| FR-11 Manage assignments, monitor unresolved | Reassign panel on request details; "Needs attention"; filters |
| FR-13 Duplicate requests (cancel or submit anyway) | `RequestManagement.findDuplicate`, 409 handling in the form |
| NFR-15 Keep entered data if sending fails | The form is never cleared on error; a draft is kept in `sessionStorage` |
| NFR-24 Works on screens from 360 px to 1920 px | `styles.css` responsive rules; bottom menu on phones |

### Additions beyond the SRS (add these to your SRS/SDD before the final submission)

| Addition | Where |
|---|---|
| **Technician reviews.** The Tenant rates a Resolved request (1–5 stars plus an optional comment), once per request. The Technician and the Manager see the ratings. | `Reviews` in `mock-server.js`; `POST /api/requests/:id/review`, `GET /api/reviews` |
| **"Other" category.** No automatic assignment; the Manager chooses any technician. | Category `managerAssigns: true`; `TechnicianAssignment.eligibleForManager` |
| **Needs replacement.** The Technician reports a part that cannot be repaired; the job stays In Progress. A resolved request records an outcome: Repaired or Replaced. | `Replacement.report`; `PATCH /api/requests/:id/replacement`; `outcome` on the status call |
| **Cancel a request.** The Tenant can cancel while the request is Submitted or Assigned, and chooses a reason. The technician is told, and the job no longer counts in their workload. | `Cancellation.cancel`; `PATCH /api/requests/:id/cancel`; status `Cancelled` |
| **Visit preferences.** Best time to visit (any time, morning, afternoon or evening), whether the technician may enter when the tenant is out, and a short note. | Question 6 on the form; shown on the technician's job card |
| **Read aloud.** Reads the main part of the page with the browser's own voice, a little slower than normal. | `js/speech.js`; header button |
| **Voice typing.** A "Speak instead of typing" button next to the text boxes. Shown only in browsers that support it (Chrome, Edge, Safari). | `js/speech.js` |
| **Arabic and right-to-left.** One button switches every screen to Arabic and mirrors the layout. Text that people typed is never changed. | `js/i18n.js`, `js/i18n-ar.js`; logical CSS properties |
| **Gentle animations.** Buttons lift, ticks draw in, and pages fade up. Everything is switched off when the device asks for reduced motion. | `styles.css` section 23 |

All schema changes are in `server/db/schema.sql`, each marked **ADDITION**.

Response time is measured from submission to first assignment (SDD 6.4).

---

## Project structure

```
index.html              Page shell, icon set, script order
css/styles.css          Design tokens, components, responsive rules
js/runtime-config.js    "mock" here; the Node server answers this file with "live"
js/config.js            API mode and SYSTEM_CONFIG (rules shared with the server)
js/i18n.js, i18n-ar.js  English / Arabic switch and the Arabic texts
js/speech.js            Read aloud and voice typing (Web Speech API)
js/mock-data.js         Sample users, categories, technicians and requests
js/mock-server.js       Simulated back end, split into the SDD modules
js/api.js               The only place screens call the "server" (REST endpoints from SDD 7.2)
js/ui.js                Shared helpers: badges, dates, cards, stepper, timeline, dialog
js/views-common.js      Login, request details, notifications, access denied
js/views-tenant.js      Tenant home, request form, sent confirmation, my requests
js/views-technician.js  Technician job list and status changes
js/views-manager.js     Overview dashboard, all requests table, technicians
js/app.js               Session, routing (#/…), header and navigation, messages
server/                 Real back end: Node.js + Express + MySQL (see server/README.md)
  db/schema.sql         All tables (SDD 6.2) + additions, indexes (SDD 6.4), rules (system_config)
  db/seed.js            Creates the database and loads the same sample data
  src/modules/          One file per SDD module (Authentication, PriorityScoring, …)
  src/routes.js         REST endpoints (SDD 7.2)
build-standalone.py     Rebuilds Maintenance-Triage-standalone.html
```

## The database (SDD section 6)

MySQL 8 is used as the SDD describes. The tables are in `server/db/schema.sql`:

| Table (SDD 6.2) | What it holds | Changes |
|---|---|---|
| `users` | All three roles. bcrypt `password_hash`, `failed_login_count` and `locked_until` for the 5-tries / 15-minute lock | + `full_name`, `unit` |
| `categories` | Repair types | + `icon`, `hint`, `manager_assigns` ("Other") |
| `technician_profiles` | One category per Technician | — |
| `maintenance_requests` | The requests. `priority_level` is set by the server | + `Cancelled` status, visit preferences, outcome, replacement and cancellation columns, `photo_name` |
| `assignments` | Every assignment and reassignment. `ended_at` closes the old one | — |
| `status_history` | Every accepted change (NFR-16) | + `event_kind` so reassignments, replacements and cancellations appear in the same timeline |
| `notification_log` | One row per message, with `delivery_status` and `attempt_count` (max 4) | + `title`, `message`, `is_read` for the in-app list; status `Pending`/`Logged` |
| `system_config` | The priority and assignment rules, and the login and email limits (NFR-18) | — |
| `reviews` | **New:** one star rating per Resolved request | new table |

- **Indexes** (SDD 6.4): tenant, status, technician and category on requests; request id on history; recipient and time on notifications.
- **Transactions:** a new request, its first history row, the assignment row and the notifications are saved together, or not at all.
- **Assignment** (SDD 5.5): the least busy matching technician, and if two are tied, the one assigned least recently. The rows are locked during the choice, so two requests sent at the same moment cannot both pick the same person.
- **Photos** are saved in `server/uploads/` with random names. MySQL stores only the path. The server checks the file's first bytes, so a renamed file cannot pass as a JPEG or PNG.
- **Times** are stored in UTC.
- **Same rules everywhere:** the server reads `SYSTEM_CONFIG` from the same `js/config.js` the browser uses. The `system_config` table can override those values.

## Sharing it with coworkers

| Way | Good for | Notes |
|---|---|---|
| **The claude.ai link** | Quick review | Demo mode. Open it, then share it from claude.ai (Share → copy link). Each person gets their own demo data. Voice typing may be blocked inside claude.ai, but it works when the file is opened directly. |
| **Send the single file** `Maintenance-Triage-standalone.html` | Email, Teams or a USB stick | Opens in any browser, works offline, and needs no install |
| **Netlify Drop or GitHub Pages** (free) | A normal web address | Drag the project folder (or the standalone file) to https://app.netlify.com/drop. Demo mode only. |
| **Render or Railway, plus a hosted MySQL** | Testing the real system together | Deploy `server/`, set the `.env` values in the host's settings, and run `npm run setup` once. Everyone then shares one database. Set `FORCE_HTTPS=true`. |

## Accessibility features
- Body text is about 20 px. A **Text size** control (A / A+ / A++) in the header is remembered on the device.
- Atkinson Hyperlegible font, designed for low-vision readers.
- Every button is at least 48–56 px tall, and icons always appear with a text label.
- Colour is never the only signal: priority and status badges have text and an icon.
- Errors are listed at the top with links to each field, and each message also appears next to its field.
- Visible keyboard focus, a "Skip to main content" link, and correct labels and headings for screen readers.
- Confirmation dialogs appear only for important actions. Success messages stay on screen until closed.
- Reduced-motion and high-contrast (forced colours) modes are supported.
- **Read aloud** and **voice typing** for people who find reading or typing hard.
- **Arabic** with a full right-to-left layout.
