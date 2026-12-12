/* Clock — "now", which the seed script can move back in time while it
   replays the sample requests (same idea as the browser demo). */
"use strict";
const Clock = {
  offset: null,
  now() { return new Date(this.offset !== null ? this.offset : Date.now()); }
};
module.exports = Clock;
