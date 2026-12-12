# Back end: Node.js + Express + MySQL

This is the real back end described in the SDD (sections 5–7). It serves the **same screens** as the browser demo. When the page is opened from this server, it switches to **live mode**:
- data is saved in MySQL;
- passwords are checked against bcrypt hashes;
- photos are saved as files;
- emails are sent by SMTP, if you set it up.

## What you need

- **Node.js 18 or newer**: https://nodejs.org (the LTS version)
- **MySQL 8**: https://dev.mysql.com/downloads/mysql/, or on a Mac with Homebrew: `brew install mysql && brew services start mysql`

## Set up (once)

```bash
cd server
npm install
cp .env.example .env
```

Open `.env` and fill in two things:
- `DB_USER` and `DB_PASSWORD`, so the server can log in to MySQL.
- `JWT_SECRET`, which must be a long random text. This command makes one:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then create the database and load the sample data:

```bash
npm run setup
```

> `npm run setup` **deletes and recreates** every table in the `maintenance_triage` database. Run it again at any time to go back to the original sample data.

## Run

```bash
npm start
```

Open http://localhost:3000 and log in with the same demo accounts (`margaret`, `james`, `sarah` and the others). The password for all of them is `demo1234`. The "Demo prototype" strip and the reset button do not appear in live mode.

## Email

When `SMTP_HOST` is empty, **no email is sent**. Each notification is still saved and shown in the app, marked "Logged". The email text is printed in the server console.

To send real emails, fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`. Any SMTP service works: your school or company mail server, Gmail with an app password, Brevo, Mailgun and so on.

The sample accounts use addresses on `example`, which cannot receive mail. Change a user's `email` in MySQL to your own address to test it.

A failed email is tried 3 more times, so 4 attempts in all. The result is saved in `notification_log.delivery_status` and `attempt_count`. A failed email never undoes the change that caused it.

## How the code maps to the SDD

| SDD module (5.1) | File |
|---|---|
| Authentication | `src/modules/authentication.js`: bcrypt, 5 tries then a 15-minute lock, 8-hour JWT |
| Access Control | `src/modules/accessControl.js`: role checks on every endpoint |
| Priority Scoring | `src/modules/priorityScoring.js`: rule from `system_config` |
| Technician Assignment | `src/modules/technicianAssignment.js`: least busy, then least recently assigned; one transaction |
| Status Tracking | `src/modules/statusTracking.js`: Assigned → In Progress → Resolved only |
| Notification | `src/modules/notification.js`: Nodemailer, up to 4 attempts |
| Request Management | `src/modules/requestManagement.js`: validation, duplicate check, photo checks |
| Dashboard | `src/modules/dashboard.js`: counts with SQL `GROUP BY` |
| *Additions* | `replacement.js`, `reviews.js`, `cancellation.js` |

| Endpoint (SDD 7.2) | Who |
|---|---|
| `POST /api/login` | anyone |
| `GET /api/me`, `GET /api/categories` | logged in |
| `GET /api/requests`, `GET /api/requests/:id` | each role sees only its own (NFR-08) |
| `POST /api/requests` (multipart, with `photo`) | Tenant |
| `PATCH /api/requests/:id/status` | assigned Technician |
| `PATCH /api/requests/:id/replacement` | assigned Technician |
| `PATCH /api/requests/:id/cancel` | Tenant (own request) |
| `POST /api/requests/:id/review`, `GET /api/reviews` | Tenant / everyone sees their own |
| `PATCH /api/requests/:id/assignment` | Property Manager |
| `GET /api/dashboard`, `GET /api/technicians` | Property Manager |
| `GET /api/notifications`, `POST /api/notifications/read-all`, `PATCH /api/notifications/:id/read` | logged in |

Errors use the codes in SDD 7.4: 400, 401, 403, 404, 409 (duplicate or already reviewed), 413 (photo too large), 423 (account locked) and 500.

## Putting it online (Render or Railway)

1. Push the whole project folder to GitHub. Do not include `.env`; `.gitignore` already leaves it out.
2. Create a MySQL database: for example Railway MySQL, Aiven, or any other MySQL 8 host.
3. Create a web service with **root directory** `server`, **build** `npm install` and **start** `npm start`.
4. In the host's settings, add the values from `.env.example`. Set `FORCE_HTTPS=true` and choose a new `JWT_SECRET`.
5. Run `npm run setup` once from the host's shell.

Uploaded photos are kept in `server/uploads/`. On hosts whose disk is wiped on every deploy, add a persistent disk for that folder.

## Security notes

- Only `index.html`, `css/`, `js/` and `uploads/` are public. The `server/` folder and `.env` are never served.
- All SQL uses placeholders (`?`), which prevents SQL injection.
- The server sets `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` on every response. With `FORCE_HTTPS=true` it also sets HSTS.
- Photo names are random and impossible to guess. They are still served without a login, so an `<img>` tag can show them. A later version could put them behind a signed link.
