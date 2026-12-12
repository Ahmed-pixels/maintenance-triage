/* HttpError — mapped to the status codes in SDD 7.4.
   The JSON body matches the browser demo: { error: { message }, fields?, existing?, attemptsLeft? } */
"use strict";
class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra || {};
  }
  body() { return Object.assign({ error: { message: this.message } }, this.extra); }
}
const iso = (d) => (d ? new Date(d).toISOString() : null);
module.exports = { HttpError, iso };
