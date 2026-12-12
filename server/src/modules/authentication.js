/* =====================================================================
   Authentication module (FR-01, NFR-09, SDD 5.1)
   • Passwords are checked against bcrypt hashes; plain passwords are never stored.
   • 5 wrong passwords in a row lock the account for 15 minutes (system_config).
   • A successful login returns a signed token (JWT) that ends after 8 hours.
   ===================================================================== */
"use strict";
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { SYS, ENV } = require("../config");
const { pool, q, one } = require("../db");
const { HttpError } = require("../errors");
const Clock = require("../clock");
const { publicUser } = require("./views");

// A real hash of a random value: checking it takes as long as a real check, so
// wrong usernames and wrong passwords cannot be told apart by timing.
const DUMMY_HASH = bcrypt.hashSync(require("crypto").randomBytes(16).toString("hex"), 10);
const GENERIC = "The username or password is not correct. Please check them and try again.";

async function login(username, password) {
  const name = String(username || "").trim().toLowerCase();
  const user = await one(pool, "SELECT * FROM users WHERE LOWER(username) = ?", [name]);
  if (!user || !user.is_active) {
    await bcrypt.compare(String(password || ""), DUMMY_HASH);
    throw new HttpError(401, GENERIC);
  }
  const now = Clock.now().getTime();
  if (user.locked_until && new Date(user.locked_until).getTime() > now) {
    const mins = Math.ceil((new Date(user.locked_until).getTime() - now) / 60e3);
    throw new HttpError(423, `This account is locked for your safety after too many wrong tries. Please try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  const ok = await bcrypt.compare(String(password || ""), user.password_hash);
  if (!ok) {
    const count = user.failed_login_count + 1;
    const left = SYS.login.maxFailedAttempts - count;
    if (left <= 0) {
      await q(pool, "UPDATE users SET failed_login_count = 0, locked_until = ? WHERE user_id = ?",
        [new Date(now + SYS.login.lockMinutes * 60e3), user.user_id]);
      throw new HttpError(423, `Too many wrong tries. For your safety this account is locked for ${SYS.login.lockMinutes} minutes.`);
    }
    await q(pool, "UPDATE users SET failed_login_count = ? WHERE user_id = ?", [count, user.user_id]);
    throw new HttpError(401, GENERIC, { attemptsLeft: left });
  }
  await q(pool, "UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE user_id = ?", [user.user_id]);
  const token = jwt.sign({ uid: user.user_id }, ENV.jwtSecret, { expiresIn: ENV.tokenHours + "h" });
  return { token, role: user.role, user: await publicUser(pool, user) };
}

/** Read the user from "Authorization: Bearer <token>"; null if missing, expired or inactive. */
async function userFromToken(token) {
  if (!token) return null;
  try {
    const p = jwt.verify(token, ENV.jwtSecret);
    const user = await one(pool, "SELECT * FROM users WHERE user_id = ?", [p.uid]);
    return user && user.is_active ? user : null;
  } catch (e) { return null; }
}

const hashPassword = (plain) => bcrypt.hash(plain, 10);

module.exports = { login, userFromToken, hashPassword };
